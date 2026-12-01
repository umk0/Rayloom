import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';import dgram from 'node:dgram';import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {verifyPackage} from '../shared/portable-release.mjs';
const root=path.resolve(import.meta.dirname,'..'),runtime=fs.mkdtempSync(path.join(os.tmpdir(),'lumen-integration-'));
const packageDir=process.argv[2]&&path.resolve(process.argv[2]);
if(packageDir)verifyPackage(packageDir);
const application=packageDir?path.join(packageDir,'app'):root;
const {CoreClient}=await import(pathToFileURL(path.join(application,'desktop/core-client.mjs')));
const core=new CoreClient(application,runtime);const report={runtime,application,physicalHardwareTested:false,checks:[]};
const ids={effects:'effects',scheduler:'scheduler',http:'httphook',hardware:'hardwaresync',e131:'e131receiver',map:'visualmap',skin:'skin'};
const rpc=(id,method,params={})=>core.call('plugin.rpc',{plugin:`org.openrgb.openrgb${ids[id]}plugin`,request:{method,...params}});
const check=(name)=>{report.checks.push(name);console.log('PASS',name);};
process.on('beforeExit',()=>{assert.equal(core.exitCode,0,'Core must exit cleanly');assert(!core.forcedKill,'Core must not need a forced kill');});
try{
 const restrictedDir=path.join(runtime,'restricted');
 const nested=path.join(restrictedDir,'plugins','extra');
 fs.mkdirSync(nested,{recursive:true});
 const scheduler='OpenRGBSchedulerPlugin.dll';
 const copied=path.join(nested,scheduler);
 fs.copyFileSync(path.join(application,'plugins','scheduler','release',scheduler),copied);
 const restricted=new CoreClient(application,restrictedDir,{allPlugins:false});
 try{
  const status=await restricted.start();
  assert.equal(status.managedPlugins,true);
  const actual=await restricted.call('plugins.list');
  assert.deepEqual(actual.map(plugin=>[plugin.id,plugin.loaded]),[['org.openrgb.openrgbeffectsplugin',true]]);
  assert.ok(fs.statSync(copied).isFile());
  check('Managed core loads only Effects in restricted mode, even with another compatible DLL in the profile');
 }finally{
  await restricted.stop();
  assert.equal(restricted.exitCode,0);
  assert.ok(!restricted.forcedKill);
 }
 await core.start();await delay(2200);report.plugins=await core.call('plugins.list');assert.equal(report.plugins.filter(p=>p.loaded).length,7);check('seven native plugin DLLs loaded');
 const [device]=await core.call('devices.list');const zone={zone_idx:0,reverse:false,self_brightness:100,name:device.name,location:device.location,serial:device.serial,description:device.description,version:device.version,vendor:device.vendor,is_segment:false,segment_idx:-1};
 const catalog=await rpc('effects','catalog');const effect=structuredClone(catalog.find(e=>e.id==='RainbowWave').defaults);effect.ControllerZones=[zone];
 assert(await core.call('profiles.save-effects',{name:'integration-scene',profile:{version:2,Effects:[effect]}}));assert((await core.call('profiles.list')).includes('integration-scene'));check('scene saved as native OpenRGB profile');
 await rpc('http','config.set',{config:{ip:'127.0.0.1',port:18764,auto_start:false,hooks:[{name:'Test',verb:0,path:'integration-scene',action:0,sub_action:'integration-scene'}]}});
 await rpc('http','start');const response=await fetch('http://127.0.0.1:18764/integration-scene',{method:'POST'});assert.equal(response.status,204);await delay(250);assert.equal((await rpc('effects','scene.get')).Effects[0].EffectClassName,'RainbowWave');await rpc('http','stop');await rpc('effects','stop');check('HTTP POST applies actual native scene');
 await rpc('scheduler','config.set',{tasks:[{name:'Integration schedule',cron_line:'* * * * * ?',action:0,sub_action:'integration-scene',run:true,next_run:0}]});await delay(1500);assert((await rpc('effects','scene.get')).Effects[0].AutoStart);await rpc('scheduler','stop');await rpc('effects','stop');check('cron timer applies actual native scene');
 const sensorColor=0x374d91;
 await rpc('hardware','config.set',{measures:[{name:'Virtual sensor test',hardware:0,hardware_feature:0,fps:30,refresh_interval:100,brightness:100,running:true,devices:[{...zone,brightness:100,is_percentage_fill:false}],measure_color:{color_stops:[[0,sensorColor],[100,sensorColor]]}}]});
 const sampleDeadline=Date.now()+5000;
 let sensorSample,colors;
 do{
  await delay(100);
  sensorSample=await rpc('hardware','config.get');
  colors=(await core.call('devices.list'))[0].colors;
 }while(Date.now()<sampleDeadline&&(Number(sensorSample.values[0])!==50||!colors.every(color=>color===sensorColor)));
 assert.equal(sensorSample.virtual,true);
 assert.equal(Number(sensorSample.values[0]),50);
 assert.ok(colors.length>0&&colors.every(color=>color===sensorColor),'Hardware Sync did not apply the rule to the whole strip');
 await rpc('hardware','stop');check('Hardware Sync reads 50% and sets the selected color on the entire virtual strip');
 await rpc('e131','config.set',{config:{enable_multicast:false,enable_autostart:false,universes:[{universe:1,members:[{controller:0,start_channel:1,start_led:0,num_leds:60,update:true}]}]}});await rpc('e131','start');await delay(200);
 const packet=Buffer.alloc(638);packet.writeUInt16BE(16,0);Buffer.from('ASC-E1.17\0\0\0').copy(packet,4);packet.writeUInt16BE(0x7000|622,16);packet.writeUInt32BE(4,18);Buffer.alloc(16,1).copy(packet,22);packet.writeUInt16BE(0x7000|600,38);packet.writeUInt32BE(2,40);packet.write('Lumen integration',44);packet[108]=100;packet.writeUInt16BE(1,113);packet.writeUInt16BE(0x7000|523,115);packet[117]=2;packet[118]=0xa1;packet.writeUInt16BE(1,121);packet.writeUInt16BE(513,123);for(let i=0;i<60;i++){packet[126+i*3]=17;packet[127+i*3]=34;packet[128+i*3]=51;}
 const socket=dgram.createSocket('udp4');try{await new Promise((resolve,reject)=>socket.send(packet,5568,'127.0.0.1',e=>e?reject(e):resolve()));}finally{socket.close();}await delay(300);assert.equal((await core.call('devices.list'))[0].colors[0],17|(34<<8)|(51<<16));assert((await rpc('e131','config.get')).received>=1);await rpc('e131','stop');check('real E1.31 UDP packet reaches virtual LEDs');
 const m=(await rpc('map','config.get')).maps[0];m.map.ctrl_zones=[{controller:{name:device.name,location:device.location,serial:device.serial,vendor:device.vendor,description:device.description,version:device.version},zone_idx:0,custom_zone_name:'Strip',settings:{shape:0,x:1,y:1,scale:1,led_spacing:1,reverse:false,custom_shape:null}}];
 await rpc('map','map.set',{index:0,name:'integration-map',map:m.map});await rpc('map','register',{index:0,enabled:true});await delay(400);assert.equal((await core.call('devices.list')).length,2);await rpc('map','background',{index:0,background:{type:'linear',angle:0,spread:0,x:.5,y:.5,colors:[{position:0,color:'#ff0000'},{position:1,color:'#0000ff'}]}});await delay(200);const mapped=(await core.call('devices.list'))[0].colors;assert.notEqual(mapped[0],mapped[59]);await rpc('map','register',{index:0,enabled:false});check('Visual Map registers a native controller and routes gradient to strip');
 const theme=await rpc('skin','config.get');await rpc('skin','config.set',{config:{...theme,name:'Integration theme',accent:'#abcdef'}});assert.equal((await rpc('skin','config.get')).accent,'#abcdef');check('Skin theme round trip');
 await assert.rejects(rpc('scheduler','config.set',{tasks:[{name:'Invalid',cron_line:'invalid',action:0,sub_action:'',run:false}]}),/cron/);check('invalid cron rejected');
} finally {
  await core.stop();
  report.exited=core.exited;
  report.exitCode=core.exitCode;
  report.forcedKill=!!core.forcedKill;
  const output=path.join(root,'artifacts','plugins-integration.json');
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,JSON.stringify(report,null,2));
}
