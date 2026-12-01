// SPDX-License-Identifier: GPL-2.0-or-later
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {buildPortableRelease} from '../shared/portable-release.mjs';
import {prepareSensorRuntime} from './prepare-sensor-runtime.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
 execFileSync(process.execPath,[path.join(root,'node_modules','electron','install.js')],{cwd:root,stdio:'inherit'});
 await prepareSensorRuntime(root);
 const result=buildPortableRelease(root);
 console.log(`${result.status}: Rayloom ${result.version} (${result.files} files) at ${result.current}`);
}catch(error){console.error(error.stack??error.message);process.exitCode=1;}
