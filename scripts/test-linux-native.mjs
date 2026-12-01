// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

assert.equal(process.platform, 'linux');
const root=path.resolve(process.argv[2]??process.cwd());
const {connectRuntime}=await import(pathToFileURL(path.join(root,'desktop','runtime-client.mjs')).href);
const profile=await fs.mkdtemp(path.join(os.tmpdir(), 'rayloom-linux-smoke-'));
const descriptor=path.join(profile,'runtime.json');
let client;
try {
  client=await connectRuntime(root,profile,'virtual');
  const deadline=Date.now()+60000;
  let snapshot;
  do{
    snapshot=await client.call('snapshot',{},5000);
    if(!snapshot.starting)break;
    await delay(200);
  }while(Date.now()<deadline);
  assert.ok(!snapshot.starting,'The virtual owner did not become ready');
  assert.ifError(snapshot.error);
  assert.equal(snapshot.mode,'virtual');
  assert.equal(snapshot.status.virtual,true);
  assert.equal(snapshot.status.managedPlugins,true);
  assert.equal(snapshot.plugins.filter(plugin=>plugin.loaded).length,7);
  assert.equal(snapshot.devices[0].colors.length,60);
  console.log('The background owner, virtual controller and seven native plugins loaded.');
} finally {
  if(client){
    try{await client.call('shutdown',{},5000);}finally{client.close();}
    const deadline=Date.now()+15000;
    let stopped=false;
    do{
      try{await fs.stat(descriptor);}catch(error){if(error.code!=='ENOENT')throw error;stopped=true;break;}
      await delay(100);
    }while(Date.now()<deadline);
    assert.ok(stopped,'The virtual owner did not shut down');
  }
  await fs.rm(profile,{recursive:true,force:true});
}
