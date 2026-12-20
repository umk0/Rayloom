import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverLayout,worldPoints} from '../shared/spatial.mjs';
import {makePortLedMap,portLedAddresses,shapePortLedMap,validatePortLedMap} from '../shared/port-led-map.mjs';
import {createSceneRecord,setSceneDevices} from '../shared/scene-library.mjs';
import {generateLayoutPoints,ledRingStartAngle,rotateLedPositions,rotateLedRing} from '../shared/device-layouts.mjs';

const strip=(name,offset=0)=>({name,vendor:name==='Nollie 8CH'?'Nollie':'Test',serial:name,ledCount:offset+80,zones:[{index:0,startIndex:offset,ledCount:80}]});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} does not match ${expected}`);

test('clockwise and reversed rings share the first LED angle and preserve sparse addresses',()=>{
 const points=makePortLedMap([122,129,134,150],4);
 for(const reverse of [false,true]){
  const ring=generateLayoutPoints('ring',points,{radius:55,startAngle:90,reverse});
  assert.deepEqual(ring.map(point=>point.led),[122,129,134,150]);
  near(ring[0].x,55);near(ring[0].y,0);near(ring[1].y,reverse?-55:55);
 }
});

test('rotating an existing ring keeps its center, radius, depth and wire order',()=>{
 const points=shapePortLedMap(makePortLedMap([12,17,25,26],4),'fan').map((p,index)=>({...p,x:p.x+25,y:p.y-40,z:index+7})).reverse();
 const rotated=rotateLedRing(points,270);
 near(ledRingStartAngle(rotated),270);
 assert.deepEqual(rotated.map(p=>[p.led,p.z]),points.map(p=>[p.led,p.z]));
 for(const p of rotated)near(Math.hypot(p.x-25,p.y+40),55);
 assert.deepEqual(rotateLedRing(rotated,270),rotated);
});

test('GPU fan rings can start independently without moving the label',()=>{
 const points=makePortLedMap([3,5,7,9,13,16,19,21,24,28],10);
 const gpu=shapePortLedMap(points,'gpu',[4,4,2],{leftAngle:90,rightAngle:180});
 near(gpu[0].x,-10);near(gpu[0].y,0);
 near(gpu[4].x,52);near(gpu[4].y,42);
 assert.deepEqual(gpu.slice(8),shapePortLedMap(points,'gpu',[4,4,2]).slice(8));
});

test('a whole irregular layout rotates around its center even if its first LED is central',()=>{
 const points=[
  {led:12,x:35,y:0,z:10},{led:16,x:10,y:-20,z:0},{led:17,x:40,y:20,z:9},{led:21,x:55,y:0,z:23},
 ];
 const rotated=rotateLedPositions(points,90);
 near(rotated[0].x,35);near(rotated[0].y,0);
 near(rotated[1].x,55);near(rotated[1].y,-25);
 assert.deepEqual(rotated.map(p=>[p.led,p.z]),points.map(p=>[p.led,p.z]));
});

test('an unopened Nollie port has capacity without inventing physical LEDs',()=>{
 const device=strip('Nollie 8CH',80),layout=discoverLayout([device]).layout;
 const port=layout.components[0];
 assert.deepEqual(port.points,[]);
 const addresses=portLedAddresses(layout,port,device);
 assert.equal(addresses.length,80);
 const points=makePortLedMap(addresses,16);
 assert.equal(points[0].led,80);assert.equal(points.at(-1).led,95);
 assert.deepEqual(validatePortLedMap(points,addresses),points);
 assert.throws(()=>validatePortLedMap([{led:79,x:0,y:0,z:0}],addresses),/addressChanged/);
 const gpu=shapePortLedMap(points,'gpu',[6,6,4]);
 assert.deepEqual(gpu.map(point=>point.led),points.map(point=>point.led));
 assert.ok(gpu.slice(0,6).every(point=>point.x<0)&&gpu.slice(6,12).every(point=>point.x>0));
 assert.ok(gpu.slice(12).every(point=>point.y===-57));
 const split=structuredClone(layout);split.components[0].points=points;
 split.components.push({...port,id:'other chain section',points:makePortLedMap(addresses.slice(16),8)});
 assert.deepEqual(portLedAddresses(split,split.components[0],device),points.map(point=>point.led));
});

test('a saved scene can add a new device and leave the old device out',()=>{
 const first=strip('First'),second=strip('Second');
 const before=discoverLayout([first]).layout;
 const current=discoverLayout([first,second],before).layout;
 const original=createSceneRecord({name:'Desk',layout:before,config:{}});
 const allowed=[current.components[1].deviceKey];
 const changed=setSceneDevices(original,current,allowed);
 assert.equal(original.layout.components.length,1);
 assert.deepEqual(changed.config.deviceKeys,allowed);
 assert.equal(worldPoints(changed.layout,'all',allowed).length,80);
 assert.ok(worldPoints(changed.layout,'all',allowed).every(point=>point.deviceKey===allowed[0]));
 assert.equal(worldPoints(changed.layout,'all',[]).length,0);
});
