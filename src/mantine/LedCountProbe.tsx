import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Group,Paper,Stack,Text} from '@mantine/core';
import type {Component,Layout} from '../studio-types';
import {localizeError} from '../../shared/localized-errors.mjs';
import {useTranslations} from './useLocale';

type Probe={session:string;count:number;total:number;expiresAt:number};
type Result=Probe|{session:string;finished:true;count:number;addresses:number[]};

export function LedCountProbe({component,layout,onCount,onClose}:{component:Component;layout:Layout;onCount:(addresses:number[])=>void;onClose:()=>void}){
 const t=useTranslations();
 const [probe,setProbe]=useState<Probe|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const session=useRef<string|null>(null),active=useRef(false),mounted=useRef(true);
 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;if(session.current)void window.rayloom.studio('calibration.cancel',{session:session.current}).catch(()=>{});};
 },[]);
 useEffect(()=>{
  if(!probe?.expiresAt)return;
  const timer=setTimeout(()=>{session.current=null;setProbe(null);setError(t('layout.probe.expired'));},Math.max(1,probe.expiresAt-Date.now()));
  return()=>clearTimeout(timer);
 },[probe?.expiresAt,t]);
 async function run(action:()=>Promise<void>){
  if(active.current)return;
  active.current=true;setBusy(true);setError('');
  try{await action();}catch(reason){if(mounted.current)setError(localizeError(reason,t));}
  finally{active.current=false;if(mounted.current)setBusy(false);}
 }
 const start=()=>run(async()=>{
  const next=await window.rayloom.studio('calibration.begin',{component:component.id,layout,ledCountProbe:true}) as Probe|null;
  if(!next)throw Error('layout.probe.expired');
  if(!mounted.current){await window.rayloom.studio('calibration.cancel',{session:next.session});return;}
  session.current=next.session;setProbe(next);
 });
 const answer=(lit:boolean)=>run(async()=>{
  if(!probe||!session.current)return;
  const next=await window.rayloom.studio('calibration.led.answer',{session:probe.session,count:probe.count,lit}) as Result;
  if(!mounted.current)return;
  if('finished' in next){session.current=null;setProbe(null);onCount(next.addresses);onClose();return;}
  setProbe(next);
 });
 const cancel=()=>run(async()=>{
  if(session.current)await window.rayloom.studio('calibration.cancel',{session:session.current});
  session.current=null;if(mounted.current)onClose();
 });
 return <Paper p="md" withBorder aria-label={t('layout.probe.title')}><Stack gap="sm">
  <Text fw={600}>{t('layout.probe.title')}</Text>
  {error&&<Alert color="red" role="alert">{error}</Alert>}
  <Text size="sm" role="status">{probe?t('layout.probe.question',{index:probe.count+1,total:probe.total}):t('layout.probe.startHelp')}</Text>
  <Group>
   {probe?<><Button loading={busy} onClick={()=>void answer(true)}>{t('layout.probe.yes')}</Button><Button variant="light" disabled={busy} onClick={()=>void answer(false)}>{t('layout.probe.no')}</Button></>:<Button loading={busy} onClick={()=>void start()}>{t('layout.probe.begin')}</Button>}
   <Button variant="subtle" disabled={busy} onClick={()=>void cancel()}>{t('layout.dialog.cancel')}</Button>
  </Group>
 </Stack></Paper>;
}
