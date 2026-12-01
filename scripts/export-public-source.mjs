// SPDX-License-Identifier: GPL-2.0-or-later
// Curated source snapshot for the public monorepo. Never follows links or copies local profiles/builds.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveReleasePaths} from '../shared/release-paths.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {source,version}=resolveReleasePaths(root);
const destination=process.argv.slice(2).find(arg=>arg!=='--dry-run');
const output=destination?path.resolve(destination):path.join(source,`Rayloom-${version}-src`);
if(!output.startsWith(source+path.sep))throw Error('Target must be inside the release source export directory');
for(let folder=output;folder!==source;folder=path.dirname(folder)){
 const stat=fs.lstatSync(folder,{throwIfNoEntry:false});
 if(stat&&!stat.isDirectory())throw Error('Invalid source export directory: '+folder);
}
const entries=['.gitignore','.github','site','LICENSE','Launch.ps1','README.md','README.ru.md','CONTRIBUTING.md','CODE_OF_CONDUCT.md','SECURITY.md','package.json','package-lock.json','tsconfig.json','vite.config.ts','index.html','legacy.html','desktop','src','shared','sdk','scripts','installer','data','tests','core','plugins','public/brand','public/licenses'];
const docs=['PLATFORMS.md','LOCALIZATION.md','RELEASING.md','BACKGROUND-RUNTIME.md','BACKGROUND-STARTUP.md','BRAND.md','BRAND-MIGRATION.md','BUILD-RETENTION.md','CANVAS-EFFECTS.md','DEVICE-CATALOG.md','DEVICE-LAYOUTS.md','EFFECT-PARAMETERS.md','EFFECT-PREVIEWS.md','HARDWARE-SYNC-WINDOWS.md','INSTALLER-UPDATE.md','PLUGIN-MIGRATION.md','PLUGIN-PROTOCOL.md','PRODUCT-DIRECTION.md','PRODUCT-PLAN.md','RELEASE-PACKAGE.md','RELEASE-PLAN.md','SOURCE-CONTROL.md','sources.lock.json'];
entries.push('licenses/native');
for(const name of docs)entries.push('docs/'+name);
const excludedDirs=new Set(['.git','.vs','.vscode','node_modules','release','_intermediate_release','build','dist','runtime','downloads','tooling','artifacts','output','outputs','__pycache__','.qm','.qmake','debug']);
const excludedExtensions=new Set(['.obj','.dll','.exe','.pdb','.ilk','.idb','.ipch','.pch','.lib','.exp','.o','.a','.so','.dylib','.qm','.log','.tmp','.cache','.class','.pyc','.user']);
const excludedPaths=new Set([
 'core/LumenRGB-Core_resource.rc','core/Rayloom-Core_resource.rc',
 'scripts/migrate-startup-task.ps1',
 'plugins/hardware-sync/dependencies/lhwm-cpp-wrapper',
 'plugins/http-hook/dependencies/cpp-httplib/test/fuzzing/corpus'
]);
let files=0,bytes=0;
// The working documentation also cites local QA reports and design artifacts.
// Keep their captions in the public copy without linking outside the snapshot.
function publicMarkdown(relative,source){
 const markdown=fs.readFileSync(source,'utf8');
 return markdown.replace(/!?\[([^\]\r\n]+)\]\(([^\s()]+)\)/g,(link,caption,href)=>{
  if(href.startsWith('#')||/^[a-z][\w+.-]*:/i.test(href))return link;
  const target=path.resolve(root,path.dirname(relative),href.split('#')[0]);
  const local=path.relative(root,target).split(path.sep).join('/');
  if(local.startsWith('artifacts/'))return caption;
  if(!fs.existsSync(target))throw Error(`Missing documentation target in ${relative}: ${href}`);
  if(local.startsWith('docs/')&&!docs.includes(local.slice(5)))return caption;
  return link;
 });
}
function copy(relative){
 const publicPath=relative.split(path.sep).join('/');
 if(excludedPaths.has(publicPath)||/^scripts\/he108-/.test(publicPath))return;
 const source=path.join(root,relative),destination=path.join(output,relative);
 if(!fs.existsSync(source))throw Error('Missing public source: '+relative);
 const stat=fs.lstatSync(source);
 if(stat.isSymbolicLink())throw Error('Source link: '+relative);
 if(stat.isDirectory()){
  if(excludedDirs.has(path.basename(source)))return;
  for(const name of fs.readdirSync(source))copy(path.join(relative,name));
  return;
 }
 if(!stat.isFile())throw Error('Unsupported source: '+relative);
 const name=path.basename(source);
 if(name==='.git'||name==='.qmake.stash'||name==='Makefile'||name.startsWith('Makefile.')||/^moc_|^ui_|^qrc_/.test(name)||excludedExtensions.has(path.extname(name).toLowerCase()))return;
 if(stat.size>25*1024*1024)throw Error('Large source file requires review: '+relative);
 const isGuide=['README.md','README.ru.md','CONTRIBUTING.md'].includes(relative)||(path.dirname(relative)==='docs'&&path.extname(relative)==='.md');
 const markdown=isGuide?publicMarkdown(relative,source):undefined;
 files++;bytes+=isGuide?Buffer.byteLength(markdown):stat.size;
 if(process.argv.includes('--dry-run'))return;
 fs.mkdirSync(path.dirname(destination),{recursive:true});
 if(fs.existsSync(destination)&&!fs.lstatSync(destination).isFile())throw Error('Export target changed: '+relative);
 if(isGuide)fs.writeFileSync(destination,markdown);
 else fs.copyFileSync(source,destination);
}
for(const entry of entries)copy(entry);
console.log(JSON.stringify({files,bytes,output,dryRun:process.argv.includes('--dry-run')}));
