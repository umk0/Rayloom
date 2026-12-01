// SPDX-License-Identifier: GPL-2.0-or-later
// Drive the real Windows plugin and its sensor process without opening hardware.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {verifyPackage} from '../shared/portable-release.mjs';

if (!process.argv[2]) throw Error('Usage: node scripts/test-windows-sensor-host.mjs PORTABLE_PACKAGE');
const packageDir = path.resolve(process.argv[2]);
const manifest = verifyPackage(packageDir);
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-sensor-host-'));
const application = path.join(temp,'app');
const source = path.join(temp,'FixtureProvider.cs');
const provider = path.join(application,'core','release','lhwm-wrapper.dll');
const report = {
  version:manifest.version, manifestSHA256:createHash('sha256').update(fs.readFileSync(path.join(packageDir,'release.json'))).digest('hex'),
  physicalHardwareTested:false, checks:[]
};
const checked = message => { report.checks.push(message); console.log('PASS',message); };

async function waitFor(callback, timeout = 12000) {
  const until = Date.now() + timeout;
  do {
    const value = await callback();
    if (value) return value;
    await delay(100);
  } while (Date.now() < until);
  throw Error('Timed out waiting for the native sensor plugin.');
}

const fixture = `
using System;
using System.Collections.Generic;
namespace LHWMWrapperNameSpace {
    public class LHWMWrapper {
        public static LHWMWrapper GetInstance() { return new LHWMWrapper(); }
        public Dictionary<string, List<Tuple<string, string, string>>> GetHardwareSensorMap() {
            return new Dictionary<string, List<Tuple<string, string, string>>> {
                { "Контроллер №1", new List<Tuple<string,string,string>> {
                    Tuple.Create("Тестовый датчик", "Temperature", "/test/температура/0")
                }}
            };
        }
        public float GetSensorValue(string id) {
            if(id != "/test/температура/0") throw new ArgumentException("Unexpected sensor ID.");
            return 75.5f;
        }
    }
}`;

try {
  fs.cpSync(path.join(packageDir,'app'),application,{recursive:true});
  // Modify only the test copy. Keep the native core virtual and --nodetect,
  // while forcing the sensor plugin down the optional library path.
  const clientPath = path.join(application,'desktop','core-client.mjs');
  const flag = "LUMEN_VIRTUAL_DEVICE:this.virtual?'1':'0'";
  const contents = fs.readFileSync(clientPath,'utf8');
  assert.ok(contents.includes(flag));
  fs.writeFileSync(clientPath,contents.replace(flag,"LUMEN_VIRTUAL_DEVICE:'0'"));
  const {CoreClient} = await import(pathToFileURL(clientPath));

  async function run(name, callback) {
    const core = new CoreClient(application,path.join(temp,name),{virtual:true});
    const rpc = (method, parameters = {}) => core.call('plugin.rpc',{
      plugin:'org.openrgb.openrgbhardwaresyncplugin',request:{method,...parameters}
    });
    try {
      await core.start();
      const status = await waitFor(async () => {
        const result = await core.call('status');
        return result.pluginsReady && result.detectionPercent >= 100 && result;
      });
      assert.equal(status.virtual,true);
      assert.equal((await core.call('plugins.list')).filter(plugin=>plugin.loaded).length,7);
      await callback(core,rpc);
    } finally {
      await core.stop();
      assert.equal(core.exitCode,0);
      assert.ok(!core.forcedKill);
    }
  }

  if (manifest.files.some(file => file.path === 'app/core/release/LibreHardwareMonitorLib.dll')) {
    await run('bundled',async (_core,rpc) => {
      const config = await rpc('config.get');
      assert.equal(config.virtual,false);
      report.bundledGroups = config.hardware.length;
      report.bundledSensors = config.hardware.reduce((count, item) => count + item.features.length, 0);
      assert.ok(report.bundledSensors > 0,'Bundled sensor provider returned no readings to Hardware Sync');
    });
    fs.unlinkSync(provider);
    checked('The bundled provider exposed the local sensor inventory without a download or physical RGB output');
  }
  assert.ok(!fs.existsSync(provider));
  await run('missing',async (_core,rpc) => {
    await assert.rejects(rpc('config.get'),/provider is unavailable/);
  });
  checked('All seven plugins loaded with the optional sensor library absent');

  fs.writeFileSync(provider,'invalid .NET assembly');
  await run('invalid',async (_core,rpc) => {
    await assert.rejects(rpc('config.get'),/provider is unavailable/);
  });
  fs.unlinkSync(provider);
  checked('An invalid sensor DLL failed without stopping the virtual core');

  fs.writeFileSync(source,fixture,'utf8');
  const compiler = path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  execFileSync(compiler,['/nologo','/target:library','/codepage:65001','/out:'+provider,source],{windowsHide:true,stdio:'inherit'});
  await run('fixture',async (core,rpc) => {
    const config = await rpc('config.get');
    assert.equal(config.virtual,false);
    assert.equal(config.hardware[0].name,'Контроллер №1');
    assert.equal(config.hardware[0].features[0].name,'Тестовый датчик (Temperature)');
    assert.equal(config.hardware[0].features[0].identifier,'/test/температура/0');
    const [device] = await core.call('devices.list');
    const zone = {zone_idx:0,reverse:false,self_brightness:100,name:device.name,location:device.location,
      serial:device.serial,description:device.description,version:device.version,vendor:device.vendor,is_segment:false,segment_idx:-1};
    const color = 0x6856aa;
    await rpc('config.set',{measures:[{name:'Managed sensor',hardware:0,hardware_feature:0,fps:30,
      refresh_interval:100,brightness:100,running:true,devices:[{...zone,brightness:100,is_percentage_fill:false}],
      measure_color:{color_stops:[[0,color],[100,color]]}}]});
    await waitFor(async () => {
      const sample = await rpc('config.get');
      const [{colors}] = await core.call('devices.list');
      report.reading = sample.values[0];
      report.color = colors[0];
      report.measure = sample.measures[0];
      report.diagnostics = (await core.call('diagnostics')).filter(log=>log.message.includes('HardwareSyncPlugin'));
      return Number(sample.values[0]) === 75.5 && colors.length > 0 && colors.every(value=>value===color);
    });
    await rpc('stop');
  });
  checked('The Windows sensor process returned a UTF-8 inventory and a 75.5 reading that reached every virtual LED');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.stack;
  for (const name of ['bundled','missing','invalid','fixture']) {
    const file = path.join(temp,name,'core.log');
    if (fs.existsSync(file)) report[name+'LogTail'] = fs.readFileSync(file,'utf8').split(/\r?\n/).slice(-25);
  }
  throw error;
} finally {
  const file = path.resolve(import.meta.dirname,'../artifacts/windows-sensor-host-integration.json');
  try {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
    console.log('Evidence:',file);
  } finally {
    assert.equal(path.dirname(fs.realpathSync(temp)),fs.realpathSync(os.tmpdir()));
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:20,retryDelay:150});
  }
}
