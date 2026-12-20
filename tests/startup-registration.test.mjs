import test from 'node:test';
import assert from 'node:assert/strict';
import {rayloomStartupCommand,syncWindowsStartup} from '../desktop/startup-registration.mjs';

const root='C:\\Programs\\Rayloom\\current\\app',profile='C:\\Rayloom Data';
const command=rayloomStartupCommand(root,profile);
const simulate=start=>{
 let registered=start;
 const calls=[];
 return {calls,get value(){return registered;},async run(args){
  calls.push(args[0]);
  if(args[0]==='QUERY'){
   if(!registered)throw Object.assign(Error('Missing'),{code:1});
   return {stdout:'    Rayloom    REG_SZ    '+registered+'\r\n'};
  }
  registered=args[0]==='ADD'?args[args.indexOf('/d')+1]:null;
 }};
};

test('login fallback is restored and removed independently of the protected task',async()=>{
 const registry=simulate();
 await syncWindowsStartup(root,profile,{enabled:true,run:registry.run});
 assert.equal(registry.value,command);
 await syncWindowsStartup(root,profile,{enabled:true,run:registry.run});
 await syncWindowsStartup(root,profile,{enabled:false,run:registry.run});
 assert.deepEqual(registry.calls,['QUERY','ADD','QUERY','QUERY','DELETE']);
});

test('the fallback never overwrites or removes a different profile registration',async()=>{
 const other=rayloomStartupCommand(root,'C:\\Other Profile'),registry=simulate(other);
 await assert.rejects(syncWindowsStartup(root,profile,{enabled:true,run:registry.run}),/другого профиля/);
 await syncWindowsStartup(root,profile,{enabled:false,run:registry.run});
 assert.equal(registry.value,other);
 assert.deepEqual(registry.calls,['QUERY','QUERY']);
});
