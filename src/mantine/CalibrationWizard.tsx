import {useEffect,useRef,useState} from 'react';
import {useTranslations} from './useLocale';
import {Button,Modal} from '@mantine/core';
import {Check,Lightbulb,Palette,RotateCcw} from 'lucide-react';
import type {Component,Layout} from '../studio-types';
import './spatial.css';

type Calibration={session:string;component:string;name:string;phase:'question'|'review'|'unsupported';step:number;answers:string[];channelOrder:string|null;expiresAt:number};
const errorText=(error:unknown)=>String(error instanceof Error?error.message:error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');

export function CalibrationWizard({component,layout,onClose,onApplied}:{component:Component;layout:Layout;onClose:()=>void;onApplied:(layout:Layout,calibrationBase?:Layout)=>void}){
 const t=useTranslations();
 const choices=[{id:'R',name:t('calibration.red'),color:'#f35b69'},{id:'G',name:t('calibration.green'),color:'#64cf93'},{id:'B',name:t('calibration.blue'),color:'#6398fa'}];
 const [calibration,setCalibration]=useState<Calibration|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[expired,setExpired]=useState(false);
 const session=useRef<string|null>(null),mounted=useRef(true),working=useRef(false),calibrationBase=useRef(layout),actionRevision=useRef(0);
 const focusAnchor=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  if(busy)return;
  const dialog=focusAnchor.current?.closest<HTMLElement>('[role="dialog"]');
  // Advancing a question removes its focused button. Keep keyboard navigation
  // and Escape in this modal instead of leaving focus on document.body.
  if(dialog&&!dialog.contains(document.activeElement))dialog.focus({preventScroll:true});
 },[calibration?.phase,calibration?.step,busy]);
 const update=(next:Calibration|null)=>{if(!mounted.current)return;session.current=next?.session??null;setCalibration(next);};
 const perform=async(action:()=>Promise<void>)=>{if(working.current||!mounted.current)return;working.current=true;++actionRevision.current;setBusy(true);setError('');try{await action();}catch(e){if(mounted.current)setError(errorText(e));}finally{working.current=false;if(mounted.current)setBusy(false);}};
 useEffect(()=>{
  mounted.current=true;
  const timer=setInterval(()=>{if(!session.current||working.current)return;const current=session.current,revision=actionRevision.current;const fresh=()=>mounted.current&&session.current===current&&!working.current&&actionRevision.current===revision;void window.rayloom.studio('calibration.state').then((next:Calibration|null)=>{if(!fresh())return;if(!next||next.session!==current){update(null);setExpired(true);}else setCalibration(next);}).catch(e=>{if(fresh())setError(errorText(e));});},1500);
  return()=>{mounted.current=false;clearInterval(timer);if(session.current)void window.rayloom.studio('calibration.cancel',{session:session.current}).catch(()=>{});};
 },[]);
 const begin=()=>perform(async()=>{
  if(session.current){await window.rayloom.studio('calibration.cancel',{session:session.current});update(null);}
  if(!mounted.current)return;
  setExpired(false);
  calibrationBase.current=layout;
  const next=await window.rayloom.studio('calibration.begin',{component:component.id,layout}) as Calibration|null;
  if(!mounted.current){if(next)await window.rayloom.studio('calibration.cancel',{session:next.session});return;}
  if(!next)throw Error(t('calibration.interrupted'));update(next);
 });
 const close=()=>perform(async()=>{if(session.current)await window.rayloom.studio('calibration.cancel',{session:session.current});update(null);if(mounted.current)onClose();});
 const answer=(color:string)=>perform(async()=>{const next=await window.rayloom.studio('calibration.step',{session:session.current,color});update(next);if(!next&&mounted.current)setExpired(true);});
 const apply=()=>perform(async()=>{
  const state=await window.rayloom.studio('calibration.apply',{session:session.current});
  const saved=state?.layout?.components?.find((item:Component)=>item.id===component.id);
  if(!saved||saved.calibration?.channelOrder!==calibration?.channelOrder)throw Error(t('calibration.notSaved'));
  update(null);onApplied(state.layout,calibrationBase.current);if(mounted.current)onClose();
 });
 return <Modal opened onClose={()=>{if(!busy)void close();}} closeOnEscape={!busy} closeOnClickOutside={!busy} closeButtonProps={{disabled:busy,'aria-label':t('calibration.closeLabel')}} centered size="lg" zIndex={1100} title={<span className="calibration-modal-title"><Palette size={21}/>{t('calibration.title')}</span>} classNames={{root:'rayloom calibration-modal',content:'calibration-wizard',body:'calibration-modal-body'}}><span ref={focusAnchor} hidden/>
  <p className="calibration-device-name">{component.name}</p>
  <div className="calibration-body">
   {error&&<p className="calibration-error" role="alert">{error}</p>}
   {expired&&<p className="calibration-notice" role="status">{t('calibration.expired')}</p>}
   {!calibration?<><p>{t('calibration.intro')}</p><div className="calibration-isolation"><Lightbulb size={21}/><div><strong>{t('calibration.portOnly')}</strong><p>{t('calibration.pauseHelp')}</p></div></div><p className="calibration-hint">{t('calibration.rgbHelp')}</p></>:calibration.phase==='question'?<>
    <div className="calibration-progress" aria-label={t('calibration.progress',{step:calibration.step+1,total:3})}>{[0,1,2].map(i=><span key={i} data-complete={i<calibration.step} data-current={i===calibration.step}>{i<calibration.step?<Check size={14}/>:i+1}</span>)}<small>{t('calibration.progress',{step:calibration.step+1,total:3})}</small></div>
    <h3>{t('calibration.question')}</h3><p>{t('calibration.look',{name:calibration.name})}</p>
    <div className="calibration-choice-grid">{choices.map(choice=><Button key={choice.id} variant="light" className="calibration-choice" disabled={busy} onClick={()=>void answer(choice.id)}><i style={{background:choice.color}}/>{choice.name}</Button>)}</div>
    <div className="calibration-other-choices"><Button variant="subtle" size="sm" disabled={busy} onClick={()=>void answer('dark')}>{t('calibration.dark')}</Button><Button variant="subtle" size="sm" disabled={busy} onClick={()=>void answer('mixed')}>{t('calibration.mixed')}</Button></div>
   </>:calibration.phase==='review'?<><div className="calibration-review-swatch"/><h3>{t('calibration.review')}</h3><p>{t('calibration.reviewHelp')}</p><div className="calibration-result"><span>{t('calibration.order')}</span><strong>{calibration.channelOrder}</strong></div><p className="calibration-hint">{t('calibration.saveHelp')}</p></>:<><h3>{t('calibration.check')}</h3><p>{t('calibration.checkHelp')}</p><p className="calibration-hint">{t('calibration.retryHelp')}</p></>}
  </div>
  <div className="calibration-footer"><Button variant="subtle" disabled={busy} onClick={()=>void close()}>{calibration?t('calibration.cancel'):t('calibration.close')}</Button>{!calibration?<Button disabled={busy} onClick={()=>void begin()}>{busy?t('calibration.preparing'):t('calibration.begin')}</Button>:calibration.phase==='question'?<span className="calibration-hint">{t('calibration.selectHelp')}</span>:<><Button variant="light" disabled={busy} onClick={()=>void begin()}><RotateCcw size={14}/>{t('calibration.retry')}</Button>{calibration.phase==='review'&&<Button disabled={busy} onClick={()=>void apply()}><Check size={14}/>{t('calibration.save')}</Button>}</>}</div>
 </Modal>;
}
