// SPDX-License-Identifier: GPL-2.0-or-later
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root=path.resolve(import.meta.dirname,'..');
const [source,output,kind]=process.argv.slice(2);
if(!source||!output||(kind&&!['--sensor-host','--sensor-adapter','--uninstall-dialog'].includes(kind)))throw Error('Expected managed source, output and optional build mode');
const vswhere=path.join(process.env['ProgramFiles(x86)'],'Microsoft Visual Studio','Installer','vswhere.exe');
const compiler=execFileSync(vswhere,[
  '-latest','-products','*','-version','[17.0,18.0)','-requires','Microsoft.Component.MSBuild',
  '-find','MSBuild\\Current\\Bin\\Roslyn\\csc.exe',
],{encoding:'utf8',windowsHide:true}).trim();
if(!compiler)throw Error('Visual Studio 2022 Build Tools with the Roslyn C# compiler are required');
const mappedRoot=root.replaceAll('=','==').replaceAll(',',',,');
const options=kind==='--sensor-host'
  ? ['/target:exe','/platform:x64','/reference:System.Web.Extensions.dll']
  : kind==='--sensor-adapter'
    ? ['/target:library','/platform:x64','/reference:'+path.resolve(path.dirname(output),'LibreHardwareMonitorLib.dll')]
    : ['/target:winexe','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
       '/reference:System.Web.Extensions.dll','/win32icon:public/brand/rayloom.ico'];
execFileSync(compiler,[
  '/nologo','/optimize+','/deterministic+',`/pathmap:${mappedRoot}=/_/Rayloom`,
  '/codepage:65001',...options,
  '/out:'+path.relative(root,output),path.relative(root,source),
  ...(!kind||kind==='--uninstall-dialog'?['desktop/NativeLocale.cs']:[]),
],{cwd:root,windowsHide:true,stdio:'inherit'});
