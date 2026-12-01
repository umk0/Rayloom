import {useEffect,useState} from 'react';
import {createTranslator,languages,resolveLocale} from '../../shared/locale.mjs';

const key='rayloom.language';
export type LocaleTranslator=(key:string,values?:Record<string,string>)=>string;

export function useLocale(){
 const [choice,setChoice]=useState(()=>localStorage.getItem(key)??'system');
 const locale=choice==='system'?resolveLocale(navigator.languages):resolveLocale([choice]);
 const t:LocaleTranslator=createTranslator(locale);
 const dir:'ltr'|'rtl'=locale==='ar'||locale==='ur'?'rtl':'ltr';
 useEffect(()=>{document.documentElement.lang=locale;},[locale]);
 return {locale,choice,t,dir,options:[{value:'system',label:t('system')},
  ...Object.entries(languages).map(([value,label])=>({value,label:String(label)}))],select(value:string){
   localStorage.setItem(key,value);setChoice(value);
  }};
}
