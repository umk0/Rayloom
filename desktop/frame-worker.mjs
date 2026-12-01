import {parentPort} from 'node:worker_threads';
import {renderSpatialFrame,sampleCanvasFrame,projectSampleIndices,calibratePackedFrame} from './frame-renderer.mjs';
let points=[],config={},effect;
let canvasFrame,canvasIndices;
parentPort.on('message',message=>{
 try{
  if(message.type==='init'){({points,config,effect}=message);canvasFrame=undefined;canvasIndices=undefined;parentPort.postMessage({id:message.id,ready:true});return;}
  const started=performance.now();let colors;
  if(message.kind==='native')colors=calibratePackedFrame(points,config,message.colors);
  else if(message.kind==='canvas'){
   if(message.frame){
    const {width,height}=message.frame;
    if(canvasFrame?.width!==width||canvasFrame.height!==height)canvasIndices=projectSampleIndices(points,width,height,config.projection);
    canvasFrame=message.frame;
   }
   colors=sampleCanvasFrame(points,config,canvasFrame,canvasIndices);
  }else colors=renderSpatialFrame(points,config,message.events,message.t,effect);
  parentPort.postMessage({id:message.id,colors,renderMs:performance.now()-started},[colors.buffer]);
 }catch(e){parentPort.postMessage({id:message.id,error:e.message});}
});
