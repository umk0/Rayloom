const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

function readJSON(file){
  try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){
    if(error.code==='ENOENT')return null;
    throw error;
  }
}

function hasOpenedEditor(dataDir){
  if(['Preferences','Local State'].some(name=>fs.existsSync(path.join(dataDir,name))))return true;
  try{return Boolean(readJSON(path.join(dataDir,'.rayloom-profile.json'))?.source);}
  catch{return true;}
}

function firstRunProfile(dataDir,previouslyOpened){
  const file=path.join(dataDir,'.rayloom-first-run.json');
  function write(state){
    const temporary=file+'.'+randomUUID()+'.tmp';
    try{
      fs.writeFileSync(temporary,JSON.stringify({state})+'\n',{flag:'wx'});
      fs.renameSync(temporary,file);
    }finally{fs.rmSync(temporary,{force:true});}
  }
  return {
    pending(){
      const current=readJSON(file);
      if(current)return current.state==='pending';
      write(previouslyOpened?'complete':'pending');
      return !previouslyOpened;
    },
    complete(){write('complete');}
  };
}

async function applyFirstRunChoices({memory,autoStart},{elevate,startup}){
  if(typeof memory!=='boolean'||typeof autoStart!=='boolean')throw Error('Выберите настройки первого запуска.');
  if(memory)await elevate(autoStart?'Register':'StartOnce');
  else if(autoStart)await startup(true);
}
module.exports={hasOpenedEditor,firstRunProfile,applyFirstRunChoices};
