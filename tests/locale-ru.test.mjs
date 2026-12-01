import test from 'node:test';
import assert from 'node:assert/strict';
import {russianCount} from '../shared/locale-ru.mjs';

test('Russian controller counts distinguish teens, singular and paucal forms',()=>{
  const names={one:'устройство',few:'устройства',many:'устройств'};
  assert.deepEqual([0,1,2,5,11,14,21,24].map(count=>russianCount(count,names)),[
    '0 устройств','1 устройство','2 устройства','5 устройств','11 устройств','14 устройств','21 устройство','24 устройства'
  ]);
});
