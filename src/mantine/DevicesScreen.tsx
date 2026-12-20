import {useEffect,useRef,useState} from 'react';
import {Accordion,Badge,Button,Group,Paper,ScrollArea,Stack,Text,TextInput,Title} from '@mantine/core';
import {History,Layers3,Lightbulb,Monitor,RefreshCw,Save,Search,Settings2} from 'lucide-react';
import type {StudioController} from './useStudio';
import type {Component} from '../studio-types';
import type {Device} from '../types';
import {deviceKey} from '../../shared/spatial.mjs';
import {dedupeDevices} from '../../shared/device-dedup.mjs';
import {isComponentAvailable} from '../../shared/device-visibility.mjs';
import {groupDevicePorts} from '../../shared/device-port-groups.mjs';
import {portLedAddresses} from '../../shared/port-led-map.mjs';
import {RayloomDisclosure,RayloomSwitch} from './StudioControls';
import {DeviceLayoutPreview} from './DeviceLayoutPreview';
import {DeviceChainDialog} from './DeviceChainDialog';
import {useTranslations} from './useLocale';
import './devices.css';

type Props={s:StudioController;onGroups:()=>void;onInspect:(id:string)=>void;onLayout:(id:string,opener:HTMLButtonElement)=>void};
type Port={zone:number;label:string;components:Component[];ledCount:number|null;configured:boolean;kind:string};
const componentName=(component:Component,device:Device,port:Port)=>component.name===device.name||component.name===`${device.name} · ${port.label}`?port.label:component.name;

function PortCard({port,device,liveDevice,s,onInspect,onLayout,onChain}:{port:Port;device:Device;liveDevice?:Device;s:StudioController;onInspect:Props['onInspect'];onLayout:Props['onLayout'];onChain:(component:Component)=>void}){
  const t=useTranslations();
  const single=port.components.length===1?port.components[0]:undefined;
  const title=single?componentName(single,device,port):port.label;
  return <Paper component="section" withBorder radius="md" p="md" className="ray-port-card" data-port-zone={port.zone} aria-label={t('devices.portAria',{name:port.label})}>
    <Group justify="space-between" align="start" wrap="nowrap" mb="sm">
      <div className="ray-port-heading"><Text fw={600}>{title}</Text>{title!==port.label&&<Text size="xs" c="dimmed">{port.label}</Text>}</div>
      {port.components.length>1&&<Badge variant="light" color="gray">{t('counts.components',{count:port.components.length})}</Badge>}
    </Group>
    <Stack gap="lg">{port.components.map(component=>{
      const available=isComponentAvailable(component,liveDevice),missingLayout=component.source==='OpenRGB LED order',probeCount=portLedAddresses(s.layout,component,liveDevice).length;
      const status=!liveDevice?t('devices.offline'):!available?t('devices.portChanged'):!component.enabled?t('devices.excluded'):t('devices.active');
      return <section key={component.id} className="ray-port-component" data-component-id={component.id} aria-label={t('devices.componentAria',{name:component.name})}>
        {!single&&<Text fw={550} size="sm" mb="xs">{componentName(component,device,port)}</Text>}
        <DeviceLayoutPreview component={component} device={liveDevice} available={available}/>
        <Group justify="space-between" gap="xs" mt="sm"><Text size="xs" c="dimmed">{component.points.length} LED</Text><Text size="xs" c={!liveDevice||!available?'orange':'dimmed'}>{status}</Text></Group>
        {missingLayout&&component.points.length>1&&<Text size="xs" c="dimmed" mt="xs">{t('devices.rawLayout')}</Text>}
        {liveDevice&&!available&&<Text size="xs" c="dimmed" mt="xs">{t('devices.changedLayout')}</Text>}
        <Group gap="xs" mt="md" className="ray-port-actions">
          <Button size="compact-sm" variant="light" disabled={s.busy||(!component.points.length&&!probeCount)} leftSection={<Layers3 size={15}/>} aria-label={t('devices.layoutAria',{name:component.name})} onClick={event=>onLayout(component.id,event.currentTarget)}>{missingLayout?t('devices.pickLayout'):t('devices.layout')}</Button>
          <Button size="compact-sm" variant="subtle" disabled={s.busy||!probeCount} leftSection={<Lightbulb size={15}/>} aria-label={t('devices.identifyAria',{name:component.name})} onClick={()=>void s.run(()=>s.identifyPort(component.id),t('devices.identifyDone'))}>{t('layout.probe.flashPort')}</Button>
          <Button size="compact-sm" variant="subtle" color="gray" leftSection={<Settings2 size={14}/>} aria-label={t('devices.configureAria',{name:component.name})} onClick={()=>onInspect(component.id)}>{t('devices.configure')}</Button>
          {component.points.length>1&&port.kind!=='single'&&<Button size="compact-sm" variant="subtle" color="gray" disabled={s.busy} onClick={()=>onChain(component)}>{t('layout.chain.open')}</Button>}
        </Group>
      </section>;
    })}</Stack>
    {!port.configured&&<Stack className="ray-port-empty" align="center" gap="xs"><Layers3 size={25}/><Text size="sm">{port.ledCount===0?t('devices.noLedSetting'):t('devices.noLayout')}</Text><Text size="xs" c="dimmed" ta="center">{port.ledCount===null?t('devices.ledPending'):port.ledCount===0?t('devices.emptyZone'):t('devices.portsPending',{count:port.ledCount})}</Text></Stack>}
  </Paper>;
}

export function DevicesScreen({s,onGroups,onInspect,onLayout}:Props){
  const t=useTranslations();
  const allDevices=dedupeDevices([...s.devices,...s.rememberedDevices]),keys=allDevices.map(device=>String(deviceKey(device))),keySignature=JSON.stringify(keys);
  const [opened,setOpened]=useState<string[]>(()=>keys),seen=useRef(new Set(keys));
  const [showRemembered,setShowRemembered]=useState(false);
  const [chain,setChain]=useState<Component|null>(null);
  const [database,setDatabase]=useState<any>(null),[query,setQuery]=useState('');
  const mounted=useRef(true);
  const connectedDevices=allDevices.filter(device=>s.liveDevices.has(deviceKey(device)));
  const rememberedOfflineDevices=allDevices.filter(device=>!s.liveDevices.has(deviceKey(device)));
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  // Discovery can finish after this screen opens. Reveal each new controller
  // once, while respecting controllers the user explicitly collapsed.
  useEffect(()=>{
    const currentKeys:string[]=JSON.parse(keySignature),added=currentKeys.filter(key=>!seen.current.has(key));
    for(const key of currentKeys)seen.current.add(key);
    setOpened(current=>[...current.filter(key=>currentKeys.includes(key)),...added]);
  },[keySignature]);
  return <Stack gap="xl" className="ray-devices-screen">
    {chain&&<DeviceChainDialog component={chain} onClose={()=>setChain(null)} onApply={segments=>s.configureChain(chain,segments)}/>}
    <Group justify="space-between"><Text c="dimmed">{t('devices.intro')}</Text><Group><Button variant="default" leftSection={<Layers3 size={16}/>} onClick={onGroups}>{t('groups')}</Button><Button variant="light" disabled={!s.ready||s.busy||s.state?.mode==='virtual'} leftSection={<RefreshCw size={16}/>} onClick={()=>void s.run(()=>window.rayloom.studio('rescan'),t('devices.rescanStarted'))}>{t('devices.rescan')}</Button></Group></Group>
    {s.dirty&&<Group className="ray-save-bar ray-device-save" justify="space-between"><Text size="sm">{t('devices.unsaved')}</Text><Button disabled={s.busy} leftSection={<Save size={15}/>} onClick={()=>void s.run(s.save,t('devices.saved'))}>{t('devices.save')}</Button></Group>}
    {connectedDevices.length>0&&<Accordion multiple value={opened} onChange={setOpened} className="ray-device-list">{connectedDevices.map(device=>{
      const key=deviceKey(device),liveDevice=s.liveDevices.get(key),ports:Port[]=groupDevicePorts(device,s.layout.components),parts=ports.flatMap(port=>port.components),enabled=parts.some(component=>component.enabled);
      return <Accordion.Item key={key} value={key}>
        <Accordion.Control icon={<Monitor size={20}/>}><Group justify="space-between" pr="md" gap="xs"><Text fw={550} className="ray-device-name">{s.alias(device)}</Text><Text size="xs" c={liveDevice?'dimmed':'orange'}>{liveDevice?t('counts.zones',{count:ports.length}):t('devices.offline')}</Text></Group></Accordion.Control>
        <Accordion.Panel><Stack gap="lg">
          <div className="ray-device-port-grid">{ports.map(port=><PortCard key={port.zone} port={port} device={device} liveDevice={liveDevice} s={s} onInspect={onInspect} onLayout={onLayout} onChain={setChain}/>)}</div>
          {!ports.length&&<Text size="sm" c="dimmed">{t('devices.zonesPending')}</Text>}
          <RayloomDisclosure title={t('devices.settings')}><Stack gap="md"><Group align="end" justify="space-between"><TextInput label={t('devices.name')} aria-label={t('devices.nameAria',{name:device.name})} maw={420} style={{flex:1}} maxLength={120} value={s.alias(device)} onChange={event=>s.edit({...s.layout,deviceAliases:{...s.layout.deviceAliases,[key]:event.currentTarget.value}})}/><RayloomSwitch label={t('devices.lightingSwitch',{name:s.alias(device)})} selected={enabled} disabled={s.busy||!s.ready||!parts.length} onChange={value=>void s.toggleDevice(key,value)}/></Group><Text size="xs" c="dimmed">{device.name}{!liveDevice?(" "+t('devices.savedLayout')):''}</Text><Text size="xs" c="dimmed">{device.metrics?t('devices.diagnostics',{fps:Number(device.metrics.driverFps??0).toFixed(1),ms:Number(device.metrics.lastMs??0).toFixed(1)}):t('devices.diagnosticsPending')}</Text></Stack></RayloomDisclosure>
        </Stack></Accordion.Panel>
      </Accordion.Item>;
    })}</Accordion>}
    {!connectedDevices.length&&<div className="ray-empty"><Monitor size={32}/><Title order={3}>{s.ready?(rememberedOfflineDevices.length?t('devices.noneConnected'):t('devices.none')):t('devices.searching')}</Title><Text c="dimmed">{rememberedOfflineDevices.length?t('devices.offlineHelp'):t('devices.noneHelp')}</Text></div>}
    {rememberedOfflineDevices.length>0&&<Accordion value={showRemembered?'remembered':null} onChange={value=>setShowRemembered(value==='remembered')} className="ray-remembered-devices">
      <Accordion.Item value="remembered">
        <Accordion.Control icon={<History size={19}/>}>
          <Group justify="space-between" pr="md" gap="xs"><Text fw={550}>{t('devices.remembered')}</Text><Badge variant="light" color="gray">{rememberedOfflineDevices.length}</Badge></Group>
        </Accordion.Control>
        <Accordion.Panel><Stack gap="xs">{rememberedOfflineDevices.map(device=>{
          const key=deviceKey(device),components=s.layout.components.filter(component=>component.deviceKey===key);
          return <Paper key={key} withBorder radius="sm" p="sm" className="ray-remembered-device"><Group justify="space-between" gap="sm" wrap="nowrap"><div><Text size="sm" fw={550}>{s.alias(device)}</Text><Text size="xs" c="dimmed">{device.name}{components.length?' · '+t('counts.savedPorts',{count:components.length}):''}</Text></div><Text size="xs" c="orange" style={{whiteSpace:'nowrap'}}>{t('devices.offline')}</Text></Group></Paper>;
        })}</Stack></Accordion.Panel>
      </Accordion.Item>
    </Accordion>}
    <RayloomDisclosure title={t('devices.catalog')} onExpandedChange={open=>{if(open&&!database)void s.run(async()=>{const result=await window.rayloom.studio('catalog');if(mounted.current)setDatabase(result);});}}><Stack gap="md"><Text size="sm" c="dimmed">{t('devices.catalogHelp')}</Text><TextInput aria-label={t('devices.searchCatalog')} placeholder={t('devices.searchHint')} leftSection={<Search size={15}/>} value={query} onChange={event=>setQuery(event.currentTarget.value)}/><ScrollArea.Autosize mah={300}>{database?.devices?.filter((device:any)=>JSON.stringify(device).toLowerCase().includes(query.toLowerCase())).slice(0,40).map((device:any,index:number)=><Group key={index} justify="space-between" py="xs"><Text size="sm">{device.Name||device.detectorName||device.RGBController}</Text><Text size="xs" c="dimmed">{device.Category} · {device.Type}</Text></Group>)}</ScrollArea.Autosize><Text size="xs" c="dimmed">{t('devices.catalogCount',{devices:database?.devices?.length??0,layouts:database?.layouts?.length??0})}</Text>{database?.sources?.map((source:any)=><Text key={source.id} size="xs" c="dimmed">{source.name} · {source.license} · {source.use==='reference-only'?t('devices.reference'):t('devices.localCatalog')}</Text>)}</Stack></RayloomDisclosure>
  </Stack>;
}
