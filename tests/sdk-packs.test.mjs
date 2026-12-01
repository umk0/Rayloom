// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {installSdkPack,loadSdkPacks} from '../desktop/sdk-packs.mjs';

const root=path.resolve(import.meta.dirname,'..');
const fixture=t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-sdk-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true,maxRetries:4}));
 const source=path.join(directory,'source'),studio=path.join(directory,'studio');
 fs.mkdirSync(source);
 fs.mkdirSync(studio);
 const manifest=name=>({schemaVersion:1,id:'org.example.pack',version:'1.0.0',name,effects:[]});
 const write=value=>fs.writeFileSync(path.join(source,'manifest.json'),JSON.stringify(value));
 return {directory,source,studio,manifest,write};
};

test('SDK installation publishes only the validated manifest and an invalid update retains the old pack',t=>{
 const f=fixture(t);
 f.write(f.manifest('First version'));
 fs.writeFileSync(path.join(f.source,'extra.txt'),'companion file');
 installSdkPack(root,f.studio,f.source);
 const installed=path.join(f.studio,'extensions','org.example.pack');
 assert.deepEqual(fs.readdirSync(installed),['manifest.json']);
 f.write({...f.manifest('Invalid update'),effects:[{id:'bad',name:'Bad',rgb:[{op:'unknown',args:[]},0,0]}]});
 assert.throws(()=>installSdkPack(root,f.studio,f.source),/Unknown expression/);
 assert.equal(loadSdkPacks(root,f.studio).plugins.at(-1).name,'First version');
 f.write({...f.manifest('Second version'),version:'2.0.0'});
 installSdkPack(root,f.studio,f.source);
 assert.equal(loadSdkPacks(root,f.studio).plugins.at(-1).name,'Second version');
});

test('SDK diagnostics isolate a corrupt pack and protect the built-in ID',t=>{
 const f=fixture(t);
 f.write({...f.manifest('Other Reactor'),id:'org.rayloom.reactor'});
 assert.throws(()=>installSdkPack(root,f.studio,f.source),/встроенным пакетом/);
 f.write(f.manifest('Working pack'));
 installSdkPack(root,f.studio,f.source);
 const invalid=path.join(f.studio,'extensions','unreadable');
 fs.mkdirSync(invalid);
 fs.writeFileSync(path.join(invalid,'manifest.json'),'{}');
 const loaded=loadSdkPacks(root,f.studio);
 assert.deepEqual(loaded.plugins.map(p=>p.id),['org.rayloom.reactor','org.example.pack']);
 assert.deepEqual(loaded.pluginErrors.map(p=>p.folder),['unreadable']);
});

test('SDK pack links are skipped and installation leaves the linked directory alone',t=>{
 const f=fixture(t);
 const extensions=path.join(f.studio,'extensions');
 const external=path.join(f.directory,'other-folder');
 fs.mkdirSync(extensions);
 fs.mkdirSync(external);
 const alias=path.join(extensions,'org.example.pack');
 try{fs.symlinkSync(external,alias,process.platform==='win32'?'junction':'dir');}
 catch(error){if(['EPERM','EACCES'].includes(error.code)){t.skip('Filesystem links unavailable');return;}throw error;}
 f.write(f.manifest('Pack'));
 assert.throws(()=>installSdkPack(root,f.studio,f.source),/обычная папка/);
 assert.deepEqual(fs.readdirSync(external),[]);
 const loaded=loadSdkPacks(root,f.studio);
 assert.deepEqual(loaded.plugins.map(plugin=>plugin.id),['org.rayloom.reactor']);
 assert.deepEqual(loaded.pluginErrors.map(item=>item.folder),['org.example.pack']);
});
