import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {createLocaleCatalog,createTranslator} from '../../shared/locale.mjs';

const key='rayloom.language';
export type LocaleTranslator=(key:string,values?:Record<string,string|number>)=>string;
const LocaleContext=createContext<LocaleTranslator>(createTranslator('ru'));
export const LocaleProvider=LocaleContext.Provider;
export const useTranslations=()=>useContext(LocaleContext);

export function useLocale(){
 const [choice,setChoice]=useState(()=>localStorage.getItem(key)??'system');
 const [catalogs,setCatalogs]=useState<Record<string,unknown>>({});
 const current=useRef(choice);current.current=choice;
 const catalog=useMemo(()=>createLocaleCatalog(catalogs),[catalogs]);
 const selected=Object.hasOwn(catalog.languages,choice)?choice:'system';
 const locale=catalog.resolve(selected==='system'?navigator.languages:[selected]);
 const t:LocaleTranslator=useMemo(()=>catalog.translator(locale),[catalog,locale]);
 const dir=catalog.direction(locale) as 'ltr'|'rtl';
 useEffect(()=>{
  let live=true;
  let generation=0;
  const refresh=()=>{
   const startingChoice=current.current, request=++generation;
   void window.rayloom.locale?.().then(result=>{
    if(!live||!result||request!==generation)return;
    setCatalogs(result.catalogs);
    if(current.current!==startingChoice)return;
    if(result.choice)setChoice(result.choice);
    else void window.rayloom.locale?.(startingChoice==='system'||Object.hasOwn(createLocaleCatalog(result.catalogs).languages,startingChoice)?startingChoice:'system').catch(console.warn);
   }).catch(console.warn);
  };
  refresh();window.addEventListener('focus',refresh);
  return()=>{live=false;window.removeEventListener('focus',refresh);};
 },[]);
 useEffect(()=>{document.documentElement.lang=locale;document.documentElement.dir=dir;},[locale,dir]);
 return {locale,choice:selected,t,dir,options:[{value:'system',label:t('system')},
  ...Object.entries(catalog.languages).map(([value,label])=>({value,label:String(label)}))],select(value:string){
   localStorage.setItem(key,value);setChoice(value);current.current=value;
   void window.rayloom.locale?.(value).catch(console.warn);
  }};
}
