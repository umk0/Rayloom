import {validateLayoutPoints} from './device-layouts.mjs';

export function portLedAddresses(layout, component, device) {
  if (!device || device.connected===false) return [];
  const zone=device.zones?.find(zone=>zone.index===component.zone);
  const start=zone?.startIndex, count=zone?.ledCount;
  const siblings=layout.components.filter(item=>item.id!==component.id &&
    item.deviceKey===component.deviceKey && item.zone===component.zone);
  if (Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(count) &&
      count>=0 && count<=4096 && start+count<=device.ledCount) {
    if (!siblings.length) return Array.from({length:count},(_,index)=>start+index);
    return component.points.map(point=>point.led).filter(led=>led>=start && led<start+count).sort((a,b)=>a-b);
  }
  if (zone || device.zones?.length) return [];
  return component.points.map(point=>point.led).filter(led=>led>=0 && led<device.ledCount).sort((a,b)=>a-b);
}

export function validatePortLedMap(points,addresses) {
  if (Array.isArray(points) && !points.length) return [];
  const result=validateLayoutPoints(points),allowed=new Set(addresses);
  if (result.some(point=>!allowed.has(point.led))) throw Error('layout.probe.addressChanged');
  return result;
}

export function makePortLedMap(addresses,count) {
  if (!Number.isInteger(count) || count<0 || count>addresses.length) throw Error('layout.probe.invalidCount');
  return addresses.slice(0,count).map((led,index)=>({led,x:index*10,y:0,z:0}));
}

export function shapePortLedMap(points,shape,counts,{leftAngle=0,rightAngle=0}={}) {
  const ordered=[...validateLayoutPoints(points)].sort((a,b)=>a.led-b.led);
  if(![leftAngle,rightAngle].every(Number.isFinite))throw Error('layout.geometry.firstAngle');
  const circle=(point,index,count,x,y,radius,startAngle)=>{
    const angle=Math.PI*2*index/count+(startAngle%360-90)*Math.PI/180;
    return {...point,x:x+Math.cos(angle)*radius,y:y+Math.sin(angle)*radius};
  };
  if (shape==='fan') return ordered.map((point,index)=>circle(point,index,ordered.length,0,0,55,leftAngle));
  const [left,right,logo]=counts??[];
  if (shape!=='gpu' || [left,right,logo].some(count=>!Number.isInteger(count) || count<0) ||
      left+right+logo!==ordered.length) throw Error('layout.probe.gpuCounts');
  return ordered.map((point,index)=>index<left?circle(point,index,left,-52,0,42,leftAngle):
    index<left+right?circle(point,index-left,right,52,0,42,rightAngle):
    {...point,x:logo===1?0:-62+124*(index-left-right)/(logo-1),y:-57});
}
