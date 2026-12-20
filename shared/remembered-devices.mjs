// SPDX-License-Identifier: GPL-2.0-or-later
import {deviceKey,identity} from './spatial.mjs';

const limit=256;
function remembered(device){
 if(typeof device?.name!=='string'||!device.name.trim()||device.serial==='VISUAL_MAP_VISUAL_CONTROLLER_SERIAL')return null;
 const zones=(Array.isArray(device.zones)?device.zones:[]).filter(zone=>Number.isInteger(zone?.index)&&zone.index>=0).map(zone=>({
  index:zone.index,name:zone.name,type:zone.type,ledCount:zone.ledCount,startIndex:zone.startIndex,
 }));
 return {...identity(device),index:-1,type:device.type,ledCount:device.ledCount??0,zoneCount:device.zoneCount??zones.length,zones,colors:[]};
}

/** Detection updates reported metadata; absent hardware stays remembered. */
export function rememberDevices(previous,detected){
 const result=new Map();
 for(const source of [previous,detected]){
  for(const entry of Array.isArray(source)?source:[]){
   const device=remembered(entry);if(!device)continue;
   const key=deviceKey(device);
   result.delete(key);result.set(key,device);
  }
 }
 return [...result.values()].slice(-limit);
}
