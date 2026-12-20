import {useEffect,useRef,useState} from 'react';
import {ActionIcon,Group,Tooltip} from '@mantine/core';
import {Copy,Minus,Square,X,PanelBottomClose} from 'lucide-react';
import {cleanPanelError} from '../../shared/panel-session.mjs';
import {useTranslations} from './useLocale';

export function WindowTitlebar({onError}:{onError?:(message:string)=>void}){
 const t=useTranslations();
 const mac=window.rayloom.platform==='darwin';
 const [pending,setPending]=useState(false),[expanded,setExpanded]=useState(false);
 const mounted=useRef(true),working=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const act=async(action:string)=>{
  if(working.current)return;working.current=true;setPending(true);
  try{
   const target=mac&&action==='maximize'?(await window.rayloom.window('state')).fullscreen?'fullscreen-exit':'fullscreen-enter':action;
   const state=await window.rayloom.window(target);if(mounted.current)setExpanded(mac?state.fullscreen:state.maximized);
  }catch(error){if(mounted.current)onError?.(cleanPanelError(error));}
  finally{working.current=false;if(mounted.current)setPending(false);}
 };
 const control=(action:string,label:string,icon:React.ReactNode,close=false)=><Tooltip key={action} label={label} openDelay={650}><ActionIcon variant="subtle" color="gray" disabled={pending} className={close?'window-close':undefined} aria-label={label} onClick={()=>void act(action)}>{icon}</ActionIcon></Tooltip>;
 const close=control('close',t('window.close'),<X size={16}/>,true);
 const minimize=control('minimize',t('window.minimize'),<Minus size={16}/>);
 const maximize=control('maximize',t('window.maximize'),expanded?<Copy size={13}/>:<Square size={13}/>);
 return <header className={'ray-window-bar'+(mac?' platform-mac':'')}>
  <div className="window-drag">
   <div className="ray-wordmark"><img src="./brand/rayloom-lightscore-wordmark.png" alt="Rayloom" draggable={false}/></div>
  </div>
  <Group gap={4} wrap="nowrap" className="window-controls">{mac?<>{close}{minimize}{maximize}</>:<>{control('hide',t('window.tray'),<PanelBottomClose size={15}/>)}{minimize}{maximize}{close}</>}</Group>
 </header>;
}
