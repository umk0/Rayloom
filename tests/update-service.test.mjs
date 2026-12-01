import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {UpdateService,compareVersions} from '../desktop/update-service.mjs';

test('version comparison uses numeric components',()=>{assert.equal(compareVersions('0.10.0','0.9.9'),1);assert.equal(compareVersions('1.0.0','1.0.0'),0);});
test('release check and checksum verified download',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-update-test-'));const bytes=Buffer.from('setup fixture'),name='Rayloom-Setup-0.7.0.exe';
 const sha=createHash('sha256').update(bytes).digest('hex');
 const fetcher=async url=>url.endsWith('/latest')?new Response(JSON.stringify({tag_name:'v0.7.0',assets:[{name,size:bytes.length,browser_download_url:`https://github.com/Umk0/Rayloom/releases/download/v0.7.0/${name}`},{name:name+'.sha256',browser_download_url:`https://github.com/Umk0/Rayloom/releases/download/v0.7.0/${name}.sha256`}]})):new Response(url.endsWith('.sha256')?sha:bytes);
 try{const updates=new UpdateService({version:'0.6.0',dataDir:dir,fetcher});assert.equal((await updates.check()).status,'available');assert.equal((await updates.download()).status,'downloaded');assert.equal(fs.readFileSync(updates.installedPath(),'utf8'),'setup fixture');}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('release asset links agree with the repository, selected tag and expected file',async()=>{
 const name='Rayloom-Setup-1.0.0.exe',tag='v1.0.0';
 const base=`https://github.com/Umk0/Rayloom/releases/download/${tag}/`;
 const checksum={name:name+'.sha256',browser_download_url:base+name+'.sha256'};
 for(const browser_download_url of [
  base.replace('/Umk0/','/another-owner/')+name,
  base.replace(`/${tag}/`,'/v0.6.0/')+name,
  base+name+'.sha256',
  base+name+'?download=1'
 ]){
  const fetcher=async()=>Response.json({tag_name:tag,assets:[{name,size:24,browser_download_url},checksum]});
  const updates=new UpdateService({version:'0.6.0',dataDir:os.tmpdir(),fetcher});
  await assert.rejects(updates.check(),/Unexpected release asset URL/);
  assert.equal(updates.available,null);
 }
});
test('the stable channel ignores previews and does not fall back to the full release listing',async()=>{
 for(const release of [null,{tag_name:'v0.7.0',prerelease:true},{tag_name:'v0.7.0',draft:true}]){
  const fetcher=async url=>{assert.ok(url.endsWith('/latest'));return release?Response.json(release):new Response('',{status:404});};
  const updates=new UpdateService({version:'0.6.0',dataDir:os.tmpdir(),fetcher});
  assert.equal((await updates.check()).status,'no-release');
 }
});
test('a portable or non-Windows copy can open the same stable release without an installer',async()=>{
 const updates=new UpdateService({version:'0.6.0',dataDir:os.tmpdir(),installable:false,
  fetcher:async()=>Response.json({tag_name:'v0.7.0',assets:[]})});
 assert.equal((await updates.check()).kind,'release-page');
 assert.equal(updates.available.releasePage,'https://github.com/umk0/Rayloom/releases/tag/v0.7.0');
 await assert.rejects(updates.download(),/no installer update/);
});
test('interrupted and invalid downloads leave no staging file and are retryable',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-update-retry-'));
 const name='Rayloom-Setup-0.7.0.exe',bytes=Buffer.from('installer data');
 const url='https://github.com/umk0/Rayloom/releases/download/v0.7.0/'+name;
 const sha=createHash('sha256').update(bytes).digest('hex');
 let attempts=0;
 const fetcher=async address=>{
  if(address.endsWith('/latest'))return Response.json({tag_name:'v0.7.0',assets:[
   {name,size:bytes.length,browser_download_url:url},{name:name+'.sha256',browser_download_url:url+'.sha256'}
  ]});
  if(address.endsWith('.sha256'))return new Response(sha);
  attempts++;
  if(attempts===1)return new Response(new ReadableStream({pull(controller){controller.error(Error('Connection lost'));}}));
  if(attempts===2)return new Response(Buffer.alloc(bytes.length));
  return new Response(bytes);
 };
 try{
  const updates=new UpdateService({version:'0.6.0',dataDir:dir,fetcher});
  await updates.check();
  const first=updates.download();
  assert.equal(updates.download(),first);
  await assert.rejects(first,/Connection lost/);
  assert.deepEqual(fs.readdirSync(path.join(dir,'updates')),[]);
  await assert.rejects(updates.download(),/checksum mismatch/);
  assert.deepEqual(fs.readdirSync(path.join(dir,'updates')),[]);
  await updates.download();
  assert.deepEqual(fs.readdirSync(path.join(dir,'updates')),[name]);
  fs.writeFileSync(updates.installedPath(),'modified');
  assert.throws(()=>updates.installedPath(),/installer changed/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
