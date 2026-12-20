import {createTranslator} from './locale.mjs';
import {validateLayout} from './spatial.mjs';
import {normalizeSceneConfig} from './scene-config.mjs';

export function sceneNameError(value,t=createTranslator('ru')){
  if(typeof value!=='string'||!value.trim())return t('scene.nameRequired');
  const name=value.trim();
  if(name.length>100)return t('scene.nameLength');
  if(/[<>:"/\\|?*\x00-\x1f]/.test(name)||/[.]$/.test(name)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name))return t('scene.nameInvalid');
  return null;
}

export function createSceneRecord({name,layout,config}){
  const error=sceneNameError(name);if(error)throw Error(error);
  const record={name:name.trim(),layout:structuredClone(validateLayout(layout)),config:normalizeSceneConfig(config)};
  if(!record.layout.groups.some(group=>group.id===record.config.group))throw Error('Выберите существующую группу перед сохранением сцены.');
  return structuredClone(record);
}

export function upsertSceneRecord(records,record,{replace=false}={}){
  const previous=records.find(item=>item.name===record.name);
  if(previous&&!replace)throw Error('Сцена с таким названием уже существует. Подтвердите замену или выберите другое название.');
  return [...records.filter(item=>item.name!==record.name),record];
}

export function sceneFingerprint(layout,config){return JSON.stringify({layout,config:normalizeSceneConfig(config)});}

export function sceneDeviceMembers(layout,config){
  if(Array.isArray(config.deviceKeys))return [...config.deviceKeys];
  const group=config.group==='all'?null:new Set(layout.groups.find(item=>item.id===config.group)?.members??[]);
  return [...new Set(layout.components.filter(item=>item.enabled&&item.points.length&&(!group||group.has(item.id))).map(item=>item.deviceKey))];
}

export function setSceneDevices(scene,current,keys){
  const selected=new Set(keys),previous=new Set(sceneDeviceMembers(scene.layout,scene.config));
  const added=new Set(keys.filter(key=>!previous.has(key)));
  const stored=new Set(scene.layout.components.map(item=>item.id));
  const components=scene.layout.components.map(item=>{
    if(!added.has(item.deviceKey))return item;
    const live=current.components.find(value=>value.id===item.id);
    return {...(item.points.length?item:live??item),enabled:true};
  });
  for(const item of current.components){
    if(selected.has(item.deviceKey)&&!stored.has(item.id))components.push(added.has(item.deviceKey)?{...item,enabled:true}:item);
  }
  const groups=scene.layout.groups.map(group=>group.id===scene.config.group&&group.id!=='all'?
    {...group,members:[...new Set([...group.members,...components.filter(item=>added.has(item.deviceKey)).map(item=>item.id)])]}:group);
  return createSceneRecord({name:scene.name,layout:{...scene.layout,components,groups},config:{...scene.config,deviceKeys:keys}});
}
