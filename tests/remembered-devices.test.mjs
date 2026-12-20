import test from 'node:test';
import assert from 'node:assert/strict';
import {rememberDevices} from '../shared/remembered-devices.mjs';

test('RAM remains remembered through a scan without SMBus access',()=>{
 const ram={name:'ENE DRAM',vendor:'ENE',serial:'',location:'DIMM 1',type:4,ledCount:8,zoneCount:1,
  zones:[{index:0,name:'RGB',startIndex:0,ledCount:8,type:1}],index:1,colors:[255]};
 const board={name:'Motherboard',vendor:'ASRock',location:'board',index:0,ledCount:4,colors:[100]};
 const first=rememberDevices(null,[board,ram]);
 const afterLogin=rememberDevices(JSON.parse(JSON.stringify(first)),[board]);
 const missing=afterLogin.find(device=>device.location==='DIMM 1');
 assert.equal(missing.index,-1);
 assert.equal(missing.zones[0].ledCount,8);
 assert.deepEqual(missing.colors,[]);
 const detectedAgain=rememberDevices(afterLogin,[{...ram,ledCount:10}]);
 assert.equal(detectedAgain.length,2);
 assert.equal(detectedAgain.find(device=>device.location==='DIMM 1').ledCount,10);
});
