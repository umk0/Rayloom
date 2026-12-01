// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export async function prepareSensorRuntime(root) {
  const {windowsSensors: sensor} = JSON.parse(fs.readFileSync(path.join(root,'docs/sources.lock.json'),'utf8'));
  if (!sensor) return;
  const temp = fs.realpathSync(os.tmpdir());
  const stage = fs.mkdtempSync(path.join(temp,'rayloom-managed-sensors-'));
  try {
    let archive = process.env.RAYLOOM_SENSOR_ARCHIVE;
    if (!archive) {
      const response = await fetch(sensor.url,{signal:AbortSignal.timeout(60000)});
      if (!response.ok) throw Error(`LibreHardwareMonitor download returned HTTP ${response.status}`);
      archive = path.join(stage,'upstream.zip');
      fs.writeFileSync(archive,Buffer.from(await response.arrayBuffer()),{flag:'wx'});
    }
    if (digest(fs.readFileSync(archive)) !== sensor.sha256) throw Error('LibreHardwareMonitor archive SHA-256 mismatch');
    const files = Object.keys(sensor.files);
    if (!files.every(name => /^[a-z0-9._-]+\.dll$/i.test(name))) throw Error('Invalid managed sensor filename');
    const sevenZip = path.join(process.env.ProgramFiles,'7-Zip','7z.exe');
    execFileSync(sevenZip,['e','-y','-bso0','-o'+stage,archive,...files],{windowsHide:true,stdio:'pipe'});
    for (const name of files) {
      if (digest(fs.readFileSync(path.join(stage,name))) !== sensor.files[name]) throw Error('Invalid managed sensor assembly: '+name);
    }
    const adapter = 'lhwm-wrapper.dll';
    execFileSync(process.execPath,[path.join(root,'scripts/compile-launcher.mjs'),
      path.join(root,'plugins/hardware-sync/RayloomSensorAdapter.cs'),path.join(stage,adapter),'--sensor-adapter'],
      {cwd:root,windowsHide:true,stdio:'inherit'});
    const target = path.join(root,'runtime','sensors');
    fs.mkdirSync(target,{recursive:true});
    for (const name of [...files,adapter]) fs.copyFileSync(path.join(stage,name),path.join(target,name));
  } finally {
    assert.equal(path.dirname(fs.realpathSync(stage)),temp);
    fs.rmSync(stage,{recursive:true,force:true});
  }
}
