import test from 'node:test';
import assert from 'node:assert/strict';
import {dedupeDevices} from '../shared/device-dedup.mjs';

const he108=(location)=>({vendor:'EPOMAKER',name:'EPOMAKER HE108',serial:'RAYLOOM:EPOMAKER-HE108',location,ledCount:108});

test('HE108 receiver and cable resolve to one physical target, preferring USB when both are present',()=>{
 const receiver=he108('HID: VID_3151&PID_5038 receiver'),usb=he108('HID: VID_3151&PID_5030 cable');
 assert.deepEqual(dedupeDevices([receiver,usb]),[usb]);
 assert.deepEqual(dedupeDevices([usb,receiver]),[usb]);
 assert.deepEqual(dedupeDevices([receiver]),[receiver]);
});
