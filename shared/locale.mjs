// SPDX-License-Identifier: GPL-2.0-or-later
import en from './locales/en.json' with {type:'json'};
import ru from './locales/ru.json' with {type:'json'};

const placeholders=value=>[...value.matchAll(/\{(\w+)\}/g)].map(match=>match[1]).sort().join(',');
const pluralSuffix=/\.(?:zero|one|two|few|many|other)$/;
const englishTemplate=key=>Object.hasOwn(en.messages,key)?en.messages[key]:pluralSuffix.test(key)?en.messages[key.replace(pluralSuffix,'.other')]:undefined;
const languageCode=value=>{
 try{return new Intl.Locale(value.replaceAll('_','-')).toString();}
 catch{return null;}
};

export function createLocaleCatalog(catalogs={}){
 const entries=new Map(Object.entries({en,ru}));
 for(const [code,catalog] of Object.entries(catalogs)){
  const tag=languageCode(code);
  if(!tag||!catalog||typeof catalog.name!=='string'||!catalog.name.trim()||!catalog.messages||Array.isArray(catalog.messages)||typeof catalog.messages!=='object')continue;
  entries.set(tag,{
   name:catalog.name.trim(),direction:catalog.direction==='rtl'?'rtl':'ltr',
   messages:{...entries.get(tag)?.messages,...Object.fromEntries(Object.entries(catalog.messages).filter(([key,text])=>{
    const reference=englishTemplate(key);
    return typeof reference==='string'&&typeof text==='string'&&text.trim()&&placeholders(text)===placeholders(reference);
   }))},
  });
 }
 /** @param {readonly string[]} [preferences] */
 const resolve=(preferences=[])=>{
  for(const preference of preferences){
   const code=languageCode(preference);if(!code)continue;
   if(entries.has(code))return code;
   const tag=new Intl.Locale(code);
   if(tag.script&&entries.has(`${tag.language}-${tag.script}`))return `${tag.language}-${tag.script}`;
   if(entries.has(tag.language))return tag.language;
  }
  return 'en';
 };
 const messages=(code,key)=>{
  const value=entries.get(code)?.messages?.[key];
  if(typeof value==='string')return value;
  return Object.hasOwn(en.messages,key)?en.messages[key]:undefined;
 };
 return {
  languages:Object.freeze(Object.fromEntries([...entries].map(([key,value])=>[key,value.name]))),
  direction:code=>entries.get(code)?.direction??'ltr',
  resolve,
  translator(code){
   const plurals=new Intl.PluralRules(entries.has(code)?code:'en');
   const englishPlurals=new Intl.PluralRules('en');
   return (key,values={})=>{
    const numeric=typeof values.count==='number';
    const form=numeric?key+'.'+plurals.select(values.count):null;
    const fallback=numeric?key+'.'+englishPlurals.select(values.count):null;
    const translated=entries.get(code)?.messages;
    const template=(form&&translated?.[form])??translated?.[key]??
      (fallback&&en.messages[fallback])??messages(code,key);
    if(!template)throw Error('Unknown message key: '+key);
    return template.replace(/\{(\w+)\}/g,(_,name)=>String(values[name]??''));
   };
  },
 };
}

export const messageKeys=Object.freeze(Object.keys(en.messages));
const defaults=createLocaleCatalog();
export const languages=defaults.languages;
export const resolveLocale=defaults.resolve;
export const createTranslator=defaults.translator;
export function validateLocales(){
 for(const [label,catalog] of Object.entries({en,ru})){
  if(Object.keys(catalog.messages).length!==messageKeys.length)throw Error('Incomplete locale: '+label);
  for(const key of messageKeys){
   const text=catalog.messages[key];
   if(typeof text!=='string'||!text.trim()||placeholders(text)!==placeholders(en.messages[key]))throw Error('Invalid locale message: '+label+' '+key);
  }
 }
}
