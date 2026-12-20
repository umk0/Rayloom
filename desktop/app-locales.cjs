// SPDX-License-Identifier: GPL-2.0-or-later
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

function readCatalogs(directory){
  const catalogs=Object.create(null);
  let files;
  try{files=fs.readdirSync(directory,{withFileTypes:true});}
  catch(error){if(error.code!=='ENOENT')console.warn('Rayloom language directory:',error.message);return catalogs;}
  for(const entry of files){
    if(!entry.isFile()||!/^\w{2,3}(?:-[a-zA-Z0-9]{2,8})*\.json$/.test(entry.name))continue;
    const file=path.join(directory,entry.name);
    try{
      if(fs.statSync(file).size<=1024*1024)catalogs[entry.name.slice(0,-5)]=JSON.parse(fs.readFileSync(file,'utf8'));
    }catch(error){console.warn('Rayloom language catalog:',entry.name,error.message);}
  }
  return catalogs;
}
function readLanguage(dataDir){
  if(!dataDir)return undefined;
  try{return JSON.parse(fs.readFileSync(path.join(dataDir,'locale.json'),'utf8')).choice;}
  catch{return undefined;}
}
function saveLanguage(dataDir,choice,locale){
  const file=path.join(dataDir,'locale.json'),temporary=file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(temporary,JSON.stringify({choice,locale})+'\n',{flag:'wx'});fs.renameSync(temporary,file);}
  finally{fs.rmSync(temporary,{force:true});}
}
module.exports={readCatalogs,readLanguage,saveLanguage};
