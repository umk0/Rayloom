/*
 * A small adapter for controllers that can store an animation locally.  This
 * is intentionally not a generic "fast frame" abstraction: each capability
 * is advertised by the native driver and has an explicit frame/time contract.
 */

export const DEVICE_ANIMATION_LOOP_SECONDS=2;

// Older local cores incorrectly advertised SET_USERGIF for this board by
// looking at the shared vendor class instead of the HE108 lightLayout profile.
export function isStockHE108(device){
 return device?.vendor==='EPOMAKER'&&device?.name==='EPOMAKER HE108';
}

export function supportsPerKeyStreaming(device){
 return !isStockHE108(device)&&device?.capabilities?.perKeyStreaming!==false;
}

export function deviceAnimationCapability(device){
 if(isStockHE108(device))return null;
 const value=device?.capabilities?.deviceAnimation;
 if(!value||!Number.isInteger(value.ledCount)||value.ledCount<1||!Number.isInteger(value.maxFrames)||value.maxFrames<2||!Number.isFinite(value.delayQuantumMs)||value.delayQuantumMs<1)return null;
 return {ledCount:value.ledCount,maxFrames:value.maxFrames,delayQuantumMs:value.delayQuantumMs,sideLightingIncluded:value.sideLightingIncluded===true};
}

export function deviceAnimationTiming(capability,fps,loopSeconds=DEVICE_ANIMATION_LOOP_SECONDS){
 if(!capability)throw Error('Устройство не поддерживает автономную анимацию.');
 if(!Number.isFinite(loopSeconds)||loopSeconds<=0||loopSeconds>60)throw Error('Недопустимая длительность петли анимации.');
 const requested=Math.max(1,Number(fps)||60),maxFps=1000/capability.delayQuantumMs,effectiveFps=Math.min(requested,maxFps);
 const frames=Math.max(2,Math.min(capability.maxFrames,Math.round(loopSeconds*effectiveFps)));
 const delayTicks=[];let assigned=0;
 for(let index=0;index<frames;index++){
  const cumulative=Math.round((index+1)*1000/(effectiveFps*capability.delayQuantumMs));
  const ticks=Math.max(1,cumulative-assigned);delayTicks.push(ticks);assigned+=ticks;
 }
 const durationMs=assigned*capability.delayQuantumMs;
 return {frames,delayTicks,durationMs,effectiveFps:frames*1000/durationMs};
}

export function bakeDeviceAnimation({device,points,fps,render,loopSeconds}={}){
 const capability=deviceAnimationCapability(device);if(!capability)throw Error('Устройство не поддерживает автономную анимацию.');
 if(!Array.isArray(points)||!points.length)throw Error('Для устройства не задан макет подсветки.');
 if(typeof render!=='function')throw Error('Не задан рендер анимации.');
 const local=points.filter(point=>Number.isInteger(point?.led)&&point.led>=0&&point.led<capability.ledCount);
 if(!local.length)throw Error('В макете нет светодиодов, поддерживаемых автономной анимацией.');
 const timing=deviceAnimationTiming(capability,fps,loopSeconds),frames=[];
 for(let frame=0;frame<timing.frames;frame++){
  const colors=render(frame/timing.effectiveFps);
  if(!colors||colors.length!==points.length)throw Error('Рендер анимации вернул неполный кадр.');
  const packed=Array(capability.ledCount).fill(0);
  for(let index=0;index<points.length;index++){
   const point=points[index],color=Number(colors[index]);
   if(point?.led>=0&&point.led<capability.ledCount&&Number.isInteger(color)&&color>=0&&color<=0xffffff)packed[point.led]=color;
  }
  frames.push(packed);
 }
 return {...timing,frames,capability};
}
