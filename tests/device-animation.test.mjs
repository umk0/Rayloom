import test from 'node:test';
import assert from 'node:assert/strict';
import {bakeDeviceAnimation,deviceAnimationCapability,deviceAnimationTiming} from '../desktop/device-animation.mjs';

const device={capabilities:{deviceAnimation:{ledCount:4,maxFrames:255,delayQuantumMs:10,sideLightingIncluded:false}}};

test('stock device animation distributes 10 ms ticks to retain a 60 FPS average',()=>{
 const capability=deviceAnimationCapability(device),timing=deviceAnimationTiming(capability,60,2);
 assert.equal(timing.frames,120);assert.equal(timing.durationMs,2000);assert.equal(timing.effectiveFps,60);
 assert.deepEqual([...new Set(timing.delayTicks)].sort((a,b)=>a-b),[1,2]);
 assert.equal(timing.delayTicks.reduce((total,tick)=>total+tick,0),200);
});

test('device animation is capped by the firmware delay quantum and preserves sparse LED identities',()=>{
 const capability=deviceAnimationCapability(device),timing=deviceAnimationTiming(capability,240,.1);
 assert.equal(timing.effectiveFps,100);assert.equal(timing.frames,10);assert(timing.delayTicks.every(tick=>tick===1));
 const points=[{led:0},{led:3},{led:4}],baked=bakeDeviceAnimation({device,points,fps:60,loopSeconds:.1,render:t=>[0x010203,0x040506,0xffffff]});
 assert.equal(baked.frames.length,6);assert.deepEqual(baked.frames[0],[0x010203,0,0,0x040506]);
});
