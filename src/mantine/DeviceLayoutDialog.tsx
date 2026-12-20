import {useEffect,useRef,useState} from 'react';
import {useTranslations} from './useLocale';
import {Accordion,Alert,Badge,Button,Group,Loader,Modal,NumberInput,ScrollArea,SimpleGrid,Stack,Tabs,Text,TextInput,UnstyledButton} from '@mantine/core';
import {Check,Save,Search} from 'lucide-react';
import type {Component,Layout,Point} from '../studio-types';
import type {Device} from '../types';
import {compatibleTemplates,makeUserTemplate,nativeLayoutTemplate,remapTemplatePoints} from '../../shared/device-layouts.mjs';
import {DeviceLayoutEditor} from './DeviceLayoutEditor';
import {LedCountProbe} from './LedCountProbe';
import {RingStartControl} from './RingStartControl';
import {makePortLedMap,portLedAddresses,shapePortLedMap} from '../../shared/port-led-map.mjs';
import './device-layout-dialog.css';

type Props={component:Component;layout:Layout;device?:Device;templates:any[];busy?:boolean;onApply:(points:Point[],expected:Point[],source:string)=>Promise<void>;onSaveTemplate:(name:string,points:Point[],replace:boolean)=>Promise<void>;onIdentify?:(led:number)=>Promise<void>;onClose:()=>void};
const copy=(points:Point[])=>points.map(point=>({...point}));
const signature=(points:Point[])=>JSON.stringify([...points].sort((a,b)=>a.led-b.led));
const binding=(component:Component)=>JSON.stringify([component.id,component.deviceKey,component.zone]);
const message=(error:unknown)=>error&&typeof error==='object'&&'message' in error?String(error.message):String(error);

function LayoutThumbnail({points}:{points:Point[]}){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs),top=Math.min(...ys),width=Math.max(10,Math.max(...xs)-left),height=Math.max(10,Math.max(...ys)-top),pad=Math.max(5,Math.max(width,height)*.08);
  return <svg className="ray-layout-thumbnail" viewBox={`${left-pad} ${top-pad} ${width+pad*2} ${height+pad*2}`} aria-hidden="true">{points.map(p=><circle key={p.led} cx={p.x} cy={p.y} r={Math.max(width,height)/70+1}/>)}</svg>;
}

/** The dialog owns a draft. Selection and template storage never apply it to a port. */
export function DeviceLayoutDialog({component,layout,device,templates,busy=false,onApply,onSaveTemplate,onIdentify,onClose}:Props){
 const t=useTranslations();
  const [base,setBase]=useState(()=>({points:copy(component.points),binding:binding(component)})),[points,setPoints]=useState(()=>copy(component.points));
  const [source,setSource]=useState(component.source),[selection,setSelection]=useState('current'),[tab,setTab]=useState<string|null>('mine'),[query,setQuery]=useState('');
  const [count,setCount]=useState<number|string>(component.points.length),[probing,setProbing]=useState(false);
  const [gpu,setGpu]=useState<number[]|null>(null);
  const [gpuAngles,setGpuAngles]=useState({leftAngle:0,rightAngle:0});
  const [catalog,setCatalog]=useState<any[]|null>(null),[catalogLoading,setCatalogLoading]=useState(false),[catalogError,setCatalogError]=useState(''),[retry,setRetry]=useState(0);
  const [name,setName]=useState(component.name.slice(0,100)+(" "+t('layout.dialog.mySuffix'))),[pending,setPending]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirmReplace,setConfirmReplace]=useState(false),[confirmDiscard,setConfirmDiscard]=useState(false),[savedTemplates,setSavedTemplates]=useState<any[]>([]);
  const mounted=useRef(true),working=useRef(false),latest=useRef({component,busy,onApply,onSaveTemplate,onIdentify,onClose});latest.current={component,busy,onApply,onSaveTemplate,onIdentify,onClose};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(tab!=='catalog'||catalog!==null)return;
    let active=true;setCatalogLoading(true);setCatalogError('');
    void window.rayloom.studio('catalog').then(value=>{if(active)setCatalog(Array.isArray(value?.layouts)?value.layouts:[]);}).catch(reason=>{if(active)setCatalogError(message(reason));}).finally(()=>{if(active)setCatalogLoading(false);});
    return()=>{active=false;};
  },[tab,catalog,retry]);
  const conflict=binding(component)!==base.binding||signature(component.points)!==signature(base.points);
  const changed=signature(points)!==signature(base.points),blocked=!!pending||busy||conflict;
  const addresses=portLedAddresses(layout,component,device);
  const zone=device?.zones?.find(item=>item.index===component.zone),native=nativeLayoutTemplate(zone,component);
  const allTemplates=[...templates.filter(item=>!savedTemplates.some(saved=>saved.name===item.name)),...savedTemplates];
  const suitable=points.length?compatibleTemplates(allTemplates,points).sort((a:any,b:any)=>Number(b.deviceKey===component.deviceKey&&b.zone===component.zone)-Number(a.deviceKey===component.deviceKey&&a.zone===component.zone)):[];
  const catalogTemplates=catalog&&points.length?compatibleTemplates(catalog,points):[];
  const shownCatalog=catalogTemplates.filter((item:any)=>`${item.name} ${item.controllerFamily??''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const safe=()=>mounted.current&&!working.current&&!latest.current.busy&&binding(latest.current.component)===base.binding&&signature(latest.current.component.points)===signature(base.points);
  const choose=(item:any,key:string)=>{
    if(!safe())return;
    try{const next=key==='current'?copy(base.points):remapTemplatePoints(item,points);setPoints(next);setCount(next.length);setGpu(null);setSource(item.name);setSelection(key);setError('');setNotice(Array.isArray(item.matrix)&&new Set(item.matrix.flat().filter((id:any)=>Number.isInteger(id)&&id>=0)).size<points.length?t('layout.dialog.partial'):'');setConfirmDiscard(false);setConfirmReplace(false);}
    catch(reason){setError(message(reason));}
  };
  const requestClose=()=>{if(!mounted.current||working.current||probing)return;if(changed){setConfirmDiscard(true);return;}onClose();};
  const changePoints=(next:Point[])=>{setPoints(next);setCount(next.length);setSource('rayloom:custom');setSelection('custom');setConfirmReplace(false);setConfirmDiscard(false);setNotice('');setError('');};
  const resetCount=(count:number)=>{changePoints(makePortLedMap(addresses,count));setGpu(null);};
  const shape=(kind:string)=>{try{changePoints(shapePortLedMap(points,kind,gpu??undefined,kind==='gpu'?gpuAngles:undefined));}catch(reason){setError(t(message(reason)));}};
  const apply=async()=>{
    if(!safe())return;
    working.current=true;setPending('apply');setError('');
    try{await latest.current.onApply(copy(points),copy(base.points),source||'rayloom:custom');if(mounted.current)latest.current.onClose();}
    catch(reason){if(mounted.current)setError(message(reason));}
    finally{working.current=false;if(mounted.current)setPending('');}
  };
  const saveTemplate=async(replace=false)=>{
    if(!safe())return;
    let template:any;
    try{template=makeUserTemplate({name,points,component:{...latest.current.component,points}});}catch(reason){setError(message(reason));return;}
    if(!replace&&allTemplates.some(item=>item.name===template.name)){setConfirmReplace(true);return;}
    working.current=true;setPending('save');setError('');
    try{await latest.current.onSaveTemplate(template.name,copy(points),replace);if(mounted.current){setSavedTemplates(previous=>[...previous.filter(item=>item.name!==template.name),template]);setNotice(t('layout.dialog.saved'));setConfirmReplace(false);}}
    catch(reason){if(mounted.current)setError(message(reason));}
    finally{working.current=false;if(mounted.current)setPending('');}
  };
  const identify=async(led:number)=>{
    if(!safe()||!latest.current.onIdentify)return;
    working.current=true;setPending('identify');
    try{await latest.current.onIdentify(led);}finally{working.current=false;if(mounted.current)setPending('');}
  };
  const card=(item:any,key:string,description:string)=>{
    let preview:Point[];try{preview=key==='current'?base.points:remapTemplatePoints(item,points);}catch{return null;}
    if(!preview.length)return null;
    return <UnstyledButton key={key} className="ray-layout-card" data-selected={selection===key||undefined} aria-pressed={selection===key} disabled={blocked} onClick={()=>choose(item,key)}><LayoutThumbnail points={preview}/><span><Text component="span" size="sm" fw={550}>{item.name}</Text><Text component="span" size="xs" c="dimmed">{description}</Text></span>{selection===key&&<Check size={15}/>}</UnstyledButton>;
  };
  return <Modal opened returnFocus={false} onClose={requestClose} title={t('layout.dialog.title',{name:component.name})} size="min(1120px, 96vw)" yOffset="3vh" classNames={{root:'rayloom ray-layout-modal'}} scrollAreaComponent={ScrollArea.Autosize} zIndex={1100} closeOnClickOutside={false} closeOnEscape={!pending&&!probing} closeButtonProps={{disabled:!!pending||probing,'aria-label':t('layout.dialog.close')}}>
    <Stack gap="md">
      <Group justify="space-between"><Text size="sm" c="dimmed">{t('layout.dialog.intro')}</Text><Badge variant="light">{points.length} LED</Badge></Group>
      {conflict&&<Alert color="orange" title={t('layout.dialog.conflict')}><Text size="sm">{t('layout.dialog.conflictHelp')}</Text><Button mt="sm" size="sm" variant="light" disabled={!!pending} onClick={()=>{setBase({points:copy(component.points),binding:binding(component)});setPoints(copy(component.points));setSource(component.source);setSelection('current');setError('');setNotice('');setConfirmDiscard(false);}}>{t('layout.dialog.reload')}</Button></Alert>}
      {error&&<Alert color="red" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
      {notice&&<Alert color="teal" role="status" withCloseButton onClose={()=>setNotice('')}>{notice}</Alert>}
      {probing?<LedCountProbe component={component} layout={layout} onCount={confirmed=>{changePoints(makePortLedMap(confirmed,confirmed.length));setGpu(null);setNotice(t('layout.probe.result',{count:confirmed.length}));}} onClose={()=>setProbing(false)}/>:<>
      {!!addresses.length&&<Group align="end">
        <NumberInput label={t('layout.probe.used')} description={t('layout.probe.capacity',{count:addresses.length})} value={count} min={0} max={addresses.length} allowDecimal={false} disabled={blocked} onChange={setCount}/>
        <Button variant="light" disabled={blocked||typeof count!=='number'||!Number.isInteger(count)||count<0||count>addresses.length} onClick={()=>{if(typeof count==='number')resetCount(count);}}>{t('layout.probe.reset')}</Button>
        <Button variant="default" disabled={blocked} onClick={()=>setProbing(true)}>{t('layout.probe.title')}</Button>
      </Group>}
      {points.length>0?<div className="ray-layout-columns">
        <section className="ray-layout-picker" aria-label={t('layout.dialog.picker')}><Tabs value={tab} onChange={setTab} keepMounted={false}>
          <Tabs.List grow><Tabs.Tab value="mine">{t('layout.dialog.mine')}</Tabs.Tab><Tabs.Tab value="catalog">{t('layout.dialog.catalog')}</Tabs.Tab></Tabs.List>
          <Tabs.Panel value="mine" pt="md"><ScrollArea.Autosize mah={460} scrollbarSize={4}><Stack gap="xs">
            {card({name:t('layout.dialog.current'),points:base.points},'current',t('layout.dialog.currentHelp'))}
            {native&&card({...native,name:t(zone?.matrix?.width?'layout.dialog.nativeMatrix':'layout.dialog.nativeOrder')},'native',t('layout.dialog.fromDevice'))}
            {suitable.map((item:any,index:number)=>card(item,'saved:'+index,item.deviceKey===component.deviceKey&&item.zone===component.zone?t('layout.dialog.savedForDevice'):item.source==='user'?t('layout.dialog.savedByUser'):t('layout.dialog.preset')))}
            {!suitable.length&&<Text size="xs" c="dimmed" p="xs">{t('layout.dialog.empty')}</Text>}
            <Button variant="light" disabled={blocked} onClick={()=>{if(safe()){setSelection('custom');setSource('rayloom:custom');setConfirmDiscard(false);}}}>{t('layout.dialog.create')}</Button>
          </Stack></ScrollArea.Autosize></Tabs.Panel>
          <Tabs.Panel value="catalog" pt="md"><Stack gap="sm"><Text size="xs" c="dimmed">{t('layout.dialog.catalogHelp')}</Text><TextInput aria-label={t('layout.dialog.search')} placeholder={t('layout.dialog.searchHint')} leftSection={<Search size={14}/>} value={query} onChange={event=>setQuery(event.currentTarget.value)}/>
            {catalogLoading&&<Group gap="xs"><Loader size="xs"/><Text size="sm">{t('layout.dialog.loading')}</Text></Group>}
            {catalogError&&<Alert color="orange">{catalogError}<Button variant="subtle" size="xs" onClick={()=>setRetry(value=>value+1)}>{t('layout.dialog.retry')}</Button></Alert>}
            <ScrollArea.Autosize mah={360} scrollbarSize={4}><Stack gap="xs">{shownCatalog.map((item:any,index:number)=>card(item,'catalog:'+(item.id??index),t('layout.dialog.checkOrder')))}</Stack></ScrollArea.Autosize>
            {catalog&&!shownCatalog.length&&<Text size="sm" c="dimmed">{t('layout.dialog.noMatches')}</Text>}
          </Stack></Tabs.Panel>
        </Tabs></section>
        <section className="ray-layout-custom" aria-label={t('layout.dialog.editor')}><Text fw={550} mb="xs">{selection==='custom'?t('layout.dialog.custom'):t('layout.dialog.preview')}</Text>
          <Group mb="sm"><Button size="xs" variant="light" disabled={blocked} onClick={()=>shape('fan')}>{t('layout.probe.fan')}</Button><Button size="xs" variant="light" disabled={blocked} onClick={()=>setGpu(gpu?null:[Math.floor(points.length/3),Math.floor(points.length/3),points.length-2*Math.floor(points.length/3)])}>{t('layout.probe.gpu')}</Button></Group>
          {gpu&&<Stack gap="xs" mb="md"><SimpleGrid cols={{base:1,sm:3}}>{['left','right','logo'].map((part,index)=><NumberInput key={part} label={t('layout.probe.'+part)} value={gpu[index]} min={0} max={points.length} allowDecimal={false} disabled={blocked} onChange={value=>setGpu(gpu.map((count,i)=>i===index?(typeof value==='number'?value:0):count))}/>)}</SimpleGrid>
          <fieldset disabled={blocked} className="rayloom-layout-fieldset"><SimpleGrid cols={{base:1,sm:2}}>
            {gpu[0]>0&&<RingStartControl label={t('layout.probe.leftAngle')} value={gpuAngles.leftAngle} onChange={leftAngle=>setGpuAngles(current=>({...current,leftAngle}))}/>}
            {gpu[1]>0&&<RingStartControl label={t('layout.probe.rightAngle')} value={gpuAngles.rightAngle} onChange={rightAngle=>setGpuAngles(current=>({...current,rightAngle}))}/>}
          </SimpleGrid></fieldset><Text size="xs" c="dimmed">{t('layout.probe.gpuHelp',{count:points.length})}</Text><Button size="xs" variant="light" disabled={blocked||gpu.reduce((total,value)=>total+value,0)!==points.length} onClick={()=>shape('gpu')}>{t('layout.geometry.apply')}</Button></Stack>}
          <DeviceLayoutEditor key={component.id} points={points} disabled={blocked} onChange={next=>{if(safe())changePoints(next);}} onIdentify={onIdentify?identify:undefined}/>
          <Accordion mt="md" variant="separated"><Accordion.Item value="save"><Accordion.Control>{t('layout.dialog.saveSection')}</Accordion.Control><Accordion.Panel><Stack gap="sm"><Text size="xs" c="dimmed">{t('layout.dialog.saveHelp')}</Text><TextInput label={t('layout.dialog.name')} value={name} maxLength={120} disabled={blocked} onChange={event=>{setName(event.currentTarget.value);setConfirmReplace(false);}}/><Button variant="light" leftSection={<Save size={15}/>} loading={pending==='save'} disabled={blocked||!name.trim()} onClick={()=>void saveTemplate()}>{t('layout.dialog.save')}</Button>{confirmReplace&&<Alert color="orange" title={t('layout.dialog.duplicate')}><Group mt="sm"><Button size="xs" disabled={blocked} onClick={()=>void saveTemplate(true)}>{t('layout.dialog.replace')}</Button><Button size="xs" variant="subtle" disabled={blocked} onClick={()=>setConfirmReplace(false)}>{t('layout.dialog.keep')}</Button></Group></Alert>}</Stack></Accordion.Panel></Accordion.Item></Accordion>
        </section>
      </div>:<Alert color="orange">{t('layout.dialog.noLeds')}</Alert>}
      {confirmDiscard&&<Alert color="orange" title={t('layout.dialog.discard')}><Text size="sm">{t('layout.dialog.discardHelp')}</Text><Group mt="sm"><Button size="sm" color="gray" disabled={!!pending} onClick={onClose}>{t('layout.dialog.discardAction')}</Button><Button size="sm" variant="subtle" onClick={()=>setConfirmDiscard(false)}>{t('layout.dialog.keepEditing')}</Button></Group></Alert>}
      <Group className="ray-layout-footer" justify="space-between"><Text size="xs" c="dimmed">{changed?t('layout.dialog.pending'):t('layout.dialog.ready')}</Text><Group><Button variant="default" disabled={!!pending} onClick={requestClose}>{t('layout.dialog.cancel')}</Button><Button loading={pending==='apply'} disabled={blocked||!changed} onClick={()=>void apply()}>{t('layout.dialog.apply')}</Button></Group></Group></>}
    </Stack>
  </Modal>;
}
