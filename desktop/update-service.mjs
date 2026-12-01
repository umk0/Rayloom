// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pipeline} from 'node:stream/promises';

const repo='umk0/Rayloom';
const normalizedRepo=repo.toLowerCase();
const latestUrl=`https://api.github.com/repos/${repo}/releases/latest`;
const versionPattern=/^\d+\.\d+\.\d+$/;
export function compareVersions(left,right){
 if(!versionPattern.test(left)||!versionPattern.test(right))throw Error('Invalid release version');
 const a=left.split('.').map(Number),b=right.split('.').map(Number);
 for(let i=0;i<3;i++)if(a[i]!==b[i])return Math.sign(a[i]-b[i]);
 return 0;
}
async function checkedFetch(url,fetcher,timeout=30000){
 const response=await fetcher(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'Rayloom-Updater'},signal:AbortSignal.timeout(timeout)});
 if(response.status===404)return null;
 if(!response.ok)throw Error(`GitHub returned ${response.status}`);
 return response;
}
function releaseAssetUrl(asset,tag){
 const url=typeof asset.browser_download_url==='string'?URL.parse(asset.browser_download_url):null;
 if(url?.origin!=='https://github.com'||url.username||url.password||url.search||url.hash)throw Error('Unexpected release asset URL');
 const [,owner,repository,...route]=url.pathname.split('/');
 if(`${owner}/${repository}`.toLowerCase()!==normalizedRepo||route.join('/')!==`releases/download/${tag}/${asset.name}`){
  throw Error('Unexpected release asset URL');
 }
 return url.href;
}
export class UpdateService{
 constructor({version,dataDir,fetcher=fetch,installable=true}={}){if(!versionPattern.test(version))throw Error('Invalid current version');this.version=version;this.dataDir=dataDir;this.fetcher=fetcher;this.installable=installable;this.available=null;this.downloaded=null;}
 async check(){
  const response=await checkedFetch(latestUrl,this.fetcher);
  this.available=null;
  const release=response?await response.json():null;
  if(!release||release.draft||release.prerelease)return {status:'no-release',current:this.version};
  const tag=String(release.tag_name||''),version=tag.replace(/^v/,'');
  if(!versionPattern.test(version))throw Error('Unexpected release tag');
  if(compareVersions(version,this.version)<=0){this.available=null;return {status:'current',current:this.version,latest:version};}
  const releasePage=`https://github.com/${repo}/releases/tag/${tag}`;
  if(!this.installable){
   this.available={version,kind:'release-page',releasePage};
   return {status:'available',current:this.version,latest:version,kind:'release-page'};
  }
  const name=`Rayloom-Setup-${version}.exe`,checksumName=name+'.sha256';
  const assets=[release.assets?.find(asset=>asset.name===name),release.assets?.find(asset=>asset.name===checksumName)];
  if(assets.some(asset=>!asset))throw Error('The latest release has no verified Windows installer');
  const [url,checksumUrl]=assets.map(asset=>releaseAssetUrl(asset,tag));
  this.available={version,name,url,checksumUrl,size:assets[0].size,kind:'installer'};
  return {status:'available',current:this.version,latest:version,size:assets[0].size};
 }
 download(onProgress){
  if(this.pending)return this.pending;
  this.pending=this.downloadAvailable(onProgress).finally(()=>{this.pending=null;});
  return this.pending;
 }
 async downloadAvailable(onProgress=()=>{}){
  if(this.available?.kind!=='installer')throw Error('There is no installer update for this copy');
  const update=this.available,dir=path.join(this.dataDir,'updates');fs.mkdirSync(dir,{recursive:true});
  const destination=path.join(dir,update.name),temporary=destination+'.'+randomUUID()+'.partial';
  const maximum=750*1024*1024;
  if(update.size>maximum)throw Error('Installer asset is too large');
  const checksumResponse=await checkedFetch(update.checksumUrl,this.fetcher);
  if(!checksumResponse)throw Error('Release checksum is missing');
  const checksum=(await checksumResponse.text()).trim().match(/^([a-f\d]{64})(?:\s+\*?[^\s]+)?$/i)?.[1]?.toLowerCase();
  if(!checksum)throw Error('Invalid release checksum');
  const response=await checkedFetch(update.url,this.fetcher,10*60*1000);if(!response||!response.body)throw Error('Installer asset is missing');
  const total=Number.isSafeInteger(update.size)&&update.size>0?update.size:null;
  const hash=createHash('sha256');let count=0,lastProgress=0;
  onProgress({phase:'downloading',progress:total?0:null});
  const output=await fs.promises.open(temporary,'wx');
  try{
   await pipeline(response.body,async function* (source){
    for await(const chunk of source){
     count+=chunk.length;
     if(count>maximum)throw Error('Installer download exceeds the size limit');
     const now=performance.now();
     if(total&&now-lastProgress>=100){
      lastProgress=now;
      onProgress({phase:'downloading',progress:count/total});
     }
     hash.update(chunk);yield chunk;
    }
   },output.createWriteStream());
   await output.close();
   onProgress({phase:'verifying',progress:null});
   if(update.size&&count!==update.size)throw Error('Installer size mismatch');
   if(hash.digest('hex')!==checksum)throw Error('Installer checksum mismatch');
   fs.renameSync(temporary,destination);this.downloaded={...update,path:destination,checksum};
   return {status:'downloaded',version:update.version,size:count};
  }finally{await output.close();await fs.promises.rm(temporary,{force:true});}
 }
 installedPath(){
  if(!this.downloaded)throw Error('Download the update first');
  const hash=createHash('sha256'),handle=fs.openSync(this.downloaded.path,'r'),buffer=Buffer.allocUnsafe(1024*1024);
  try{while(true){const length=fs.readSync(handle,buffer,0,buffer.length,null);if(!length)break;hash.update(buffer.subarray(0,length));}}finally{fs.closeSync(handle);}
  if(hash.digest('hex')!==this.downloaded.checksum)throw Error('Downloaded installer changed');
  return this.downloaded.path;
 }
}
