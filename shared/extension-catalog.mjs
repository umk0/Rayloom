import {createTranslator} from './locale.mjs';

export const builtInExtensions = [
  {id:'effects',nativeId:'org.openrgb.openrgbeffectsplugin',titleKey:'ext.builtin.effects',descriptionKey:'ext.builtin.effects.help',icon:'effects'},
  {id:'visual-map',nativeId:'org.openrgb.openrgbvisualmapplugin',titleKey:'ext.builtin.visual-map',descriptionKey:'ext.builtin.visual-map.help',icon:'map'},
  {id:'hardware-sync',nativeId:'org.openrgb.openrgbhardwaresyncplugin',titleKey:'ext.builtin.hardware-sync',descriptionKey:'ext.builtin.hardware-sync.help',icon:'hardware'},
  {id:'scheduler',nativeId:'org.openrgb.openrgbschedulerplugin',titleKey:'ext.builtin.scheduler',descriptionKey:'ext.builtin.scheduler.help',icon:'schedule'},
  {id:'http-hook',nativeId:'org.openrgb.openrgbhttphookplugin',titleKey:'ext.builtin.http-hook',descriptionKey:'ext.builtin.http-hook.help',icon:'events'},
  {id:'e131',nativeId:'org.openrgb.openrgbe131receiverplugin',titleKey:'ext.builtin.e131',descriptionKey:'ext.builtin.e131.help',icon:'network'},
  {id:'skin',nativeId:'org.openrgb.openrgbskinplugin',titleKey:'ext.builtin.skin',descriptionKey:'ext.builtin.skin.help',icon:'theme'},
];

/** @param {{id:string,nativeId:string}} extension @param {any} snapshot @param {string|null} [sensorProviderStatus] @param {ReturnType<typeof createTranslator>} [t] */
export function nativeExtensionState(extension,snapshot,sensorProviderStatus=null,t=createTranslator('ru')){
  const plugin=snapshot?.plugins?.find(p=>p.id===extension.nativeId);
  const version=plugin?.version?String(plugin.version):'';
  if(snapshot?.error)return {available:false,label:t('ext.status.offline'),color:'red',detail:t('ext.status.offline.help'),version};
  if(plugin?.incompatible)return {available:false,label:t('ext.status.incompatible'),color:'red',detail:t('ext.status.incompatible.help'),version};
  if(plugin?.loaded){
    if(extension.id==='hardware-sync'&&sensorProviderStatus==='missing'){
      return {available:true,label:t('ext.status.needsLibrary'),color:'yellow',detail:t('ext.status.needsLibrary.help'),version};
    }
    if(extension.id==='hardware-sync'&&sensorProviderStatus==='bundled-missing'){
      return {available:true,label:t('ext.status.bundledMissing'),color:'yellow',detail:t('ext.status.bundledMissing.help'),version};
    }
    return {available:true,label:t('ext.status.available'),color:'green',detail:'',version};
  }
  if(snapshot?.starting||!snapshot?.status?.pluginsReady)return {available:false,label:t('ext.status.loading'),color:'gray',detail:t('ext.status.loading.help'),version};
  return {available:false,label:t('ext.status.unavailable'),color:'yellow',detail:t('ext.status.unavailable.help'),version};
}

export function matchesExtension(query,...values){
  const terms=String(query).trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const haystack=values.filter(Boolean).join(' ').toLocaleLowerCase();
  return terms.every(term=>haystack.includes(term));
}
