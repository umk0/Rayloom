import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {bundledProviderStatus,downloadAndInstallProvider,providerDigest,providerDownload,providerStatus} from '../shared/sensor-provider.mjs';
import {isSensorProviderUnavailable} from '../shared/panel-session.mjs';

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-sensor-download-'));
  t.after(()=>{
    assert.equal(path.dirname(dir),os.tmpdir());
    assert.match(path.basename(dir),/^rayloom-sensor-download-/);
    fs.rmSync(dir,{recursive:true,force:true});
  });
  return {dir,target:path.join(dir,'lhwm-wrapper.dll')};
}

test('sensor download uses the pinned official artifact and reports HTTP or connection failure',async t=>{
  const {dir,target}=fixture(t);
  await assert.rejects(downloadAndInstallProvider(target,async(url,options)=>{
    assert.equal(url,providerDownload);
    assert.equal(options.headers.Accept,'application/octet-stream');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(null,{status:404});
  }),/HTTP 404/);
  await assert.rejects(downloadAndInstallProvider(target,async()=>{throw Error('offline');}),/Проверьте подключение/);
  assert.equal(providerStatus(target),'missing');
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test('truncated, oversized and checksum-mismatching downloads preserve the previous provider file',async t=>{
  const {dir,target}=fixture(t);
  const original=Buffer.from('older provider');
  fs.writeFileSync(target,original);
  for(const sample of [Buffer.alloc(100),Buffer.alloc(3_489_280),Buffer.alloc(3_489_281)]){
    await assert.rejects(downloadAndInstallProvider(target,async()=>new Response(sample)),/Файл отличается/);
    assert.deepEqual(fs.readFileSync(target),original);
  }
  assert.deepEqual(fs.readdirSync(dir),['lhwm-wrapper.dll']);
});

test('a stream that disconnects reports a recoverable error without installing a partial DLL',async t=>{
  const {dir,target}=fixture(t);
  const body=new ReadableStream({start(controller){controller.error(Error('connection dropped'));}});
  await assert.rejects(downloadAndInstallProvider(target,async()=>new Response(body)),/Загрузка библиотеки прервалась/);
  assert.equal(providerStatus(target),'missing');
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test('the hardware panel distinguishes a known unavailable provider from other plugin errors',()=>{
  assert.equal(isSensorProviderUnavailable(new Error("Error invoking remote method 'rayloom:plugin': Error: LibreHardwareMonitor provider is unavailable")),true);
  assert.equal(isSensorProviderUnavailable('Ядро ещё запускается'),false);
  assert.equal(isSensorProviderUnavailable('Разрыв связи с движком'),false);
});

test('bundled sensor status never requests the legacy OpenRGB download',t=>{
  const {dir}=fixture(t);
  assert.equal(bundledProviderStatus(dir),null);
  fs.writeFileSync(path.join(dir,'portable-release.json'),JSON.stringify({sensorProvider:'bundled'}));
  const folder=path.join(dir,'core','release');
  fs.mkdirSync(folder,{recursive:true});
  assert.equal(bundledProviderStatus(dir),'bundled-missing');
  for(const file of ['Rayloom-Sensors.exe','LibreHardwareMonitorLib.dll','lhwm-wrapper.dll']){
    fs.writeFileSync(path.join(folder,file),'fixture');
  }
  assert.equal(bundledProviderStatus(dir),'installed');
});

test('protected startup rejects an unverified provider and publishes verified bytes through the secure writer',{skip:process.platform!=='win32'},t=>{
  const {dir}=fixture(t);
  const helper=path.resolve(import.meta.dirname,'../scripts/protected-runtime.ps1');
  assert.ok(fs.readFileSync(helper,'utf8').includes(providerDigest),'ordinary and protected installers pin the same digest');
  const powershell=path.join(process.env.WINDIR,'System32/WindowsPowerShell/v1.0/powershell.exe');
  const literal=value=>"'"+value.replaceAll("'","''")+"'";
  const command=`
$ErrorActionPreference='Stop'
. ${literal(helper)}
$source=Join-Path ${literal(dir)} 'source'
$protected=Join-Path ${literal(dir)} 'approved'
$relative='app/core/release/lhwm-wrapper.dll'
foreach($root in @($source,$protected)){[IO.Directory]::CreateDirectory((Join-Path $root 'app/core/release'))|Out-Null}
$from=Join-Path $source $relative
$to=Join-Path $protected $relative
[IO.File]::WriteAllBytes($from,[byte[]]::new(3489280))
Sync-RayloomProtectedSensorProvider $source $protected
if(Test-Path -LiteralPath $to){throw 'Unverified file reached protected runtime'}
function Read-RayloomPinnedSensorProvider([string]$Path) {
    if((Test-Path -LiteralPath $Path) -and [IO.File]::ReadAllText($Path) -ceq 'verified fixture'){
        return ,([Text.Encoding]::ASCII.GetBytes('verified fixture'))
    }
}
function Assert-RayloomSecureItem([string]$Path,[bool]$Directory) {
    if(-not $Path.StartsWith($protected+[IO.Path]::DirectorySeparatorChar) -and $Path -cne $protected){throw 'Not a fixture path'}
    if((Get-Item -LiteralPath $Path).PSIsContainer -ne $Directory){throw 'Unexpected file type'}
}
$script:secureWrites=0
function New-RayloomProtectedFile([string]$Path,[IO.Stream]$Bytes) {
    $script:secureWrites++
    $stream=[IO.File]::Open($Path,[IO.FileMode]::CreateNew)
    try { $Bytes.CopyTo($stream) } finally { $stream.Dispose() }
}
[IO.File]::WriteAllText($from,'verified fixture')
Sync-RayloomProtectedSensorProvider $source $protected
Sync-RayloomProtectedSensorProvider $source $protected
if([IO.File]::ReadAllText($to) -cne 'verified fixture' -or $secureWrites -ne 1){throw 'Verified library was not published once'}
if(Get-ChildItem -LiteralPath (Split-Path -Parent $to) -Filter '*.tmp'){throw 'Temporary file remains'}
[Console]::WriteLine('verified')
`;
  const encoded=Buffer.from(command,'utf16le').toString('base64');
  assert.equal(execFileSync(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',encoded],{
    encoding:'utf8',windowsHide:true,timeout:15000
  }).trim(),'verified');
});
