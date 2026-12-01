import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {applyFirstRunChoices,firstRunProfile,hasOpenedEditor} from '../desktop/first-run.cjs';

function fixture(t){
  const parent=fs.realpathSync(os.tmpdir());
  const data=fs.mkdtempSync(path.join(parent,'rayloom-first-run-'));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(data)),parent);
    fs.rmSync(data,{recursive:true,force:true});
  });
  return data;
}

test('the first-run dialog stays pending through an interrupted opening and is shown once',t=>{
  const data=fixture(t);
  const open=()=>firstRunProfile(data,hasOpenedEditor(data));
  assert.equal(open().pending(),true);
  fs.writeFileSync(path.join(data,'Preferences'),'{}');
  assert.equal(open().pending(),true);
  open().complete();
  assert.equal(open().pending(),false);
  fs.unlinkSync(path.join(data,'Preferences'));
  assert.equal(open().pending(),false);
});

test('already opened and transferred profiles keep their current settings',t=>{
  for(const [name,value] of [['Local State','{}'],['.rayloom-profile.json','{"source":"existing profile"}']]){
    const data=fixture(t);
    fs.writeFileSync(path.join(data,name),value);
    assert.equal(firstRunProfile(data,hasOpenedEditor(data)).pending(),false);
  }
});

test('first-run choices distinguish memory-only, ordinary startup, both and skip',async()=>{
  const calls=[];
  const actions={elevate:async op=>calls.push(op),startup:async value=>calls.push(value)};
  for(const [memory,autoStart,expected] of [
    [false,false,[]],[true,false,['StartOnce']],[false,true,[true]],[true,true,['Register']],
  ]){
    calls.length=0;
    await applyFirstRunChoices({memory,autoStart},actions);
    assert.deepEqual(calls,expected);
  }
  await assert.rejects(applyFirstRunChoices({memory:'true',autoStart:true},actions),/Выберите настройки/);
});
