import {useEffect,useRef,useState} from 'react';
import {useTranslations} from './useLocale';
import {Alert,Button,Checkbox,Divider,Group,Modal,ScrollArea,Stack,Text,TextInput,Title} from '@mantine/core';
import {useForm} from '@mantine/form';
import {Download,Gamepad2,Layers3,Save,Search} from 'lucide-react';
import {sceneDeviceMembers,sceneFingerprint,sceneNameError,setSceneDevices} from '../../shared/scene-library.mjs';
import type {Component,Layout} from '../studio-types';
import {RayloomDisclosure,RayloomSwitch} from './StudioControls';
import type {StudioController} from './useStudio';

const views=new Map<string,{name:string;query:string;savedFingerprint?:string}>();
export function ScenesScreen({s,onLoaded,onNative}:{s:StudioController;onLoaded:()=>void;onNative:()=>void}){
 const t=useTranslations();
  const scope=s.state?.mode??s.snapshot.mode??'hardware';
  const remembered=useRef(views.get(scope)??{name:t('scene.default'),query:''});
  const [query,setQuery]=useState(remembered.current.query),[confirm,setConfirm]=useState<{kind:'replace'|'load';name:string}|null>(null);
  const [pending,setPending]=useState(''),[error,setError]=useState('');
  const [members,setMembers]=useState<{target:string|null;keys:string[]}|null>(null);
  const mounted=useRef(true),working=useRef(false),latest=useRef(s);latest.current=s;
  const form=useForm({mode:'uncontrolled',initialValues:{name:remembered.current.name},validate:{name:value=>sceneNameError(value,t)},onValuesChange:values=>{
    remembered.current={...remembered.current,name:values.name};views.set(scope,remembered.current);
  }});
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const scenes=s.state?.scenes??[];
  const visible=scenes.filter((scene:any)=>scene.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const blocked=!!pending||s.busy||!s.ready;
  const save=async(name:string,replace=false)=>{
    if(working.current||latest.current.busy||!latest.current.ready)return;
    working.current=true;setPending('save');setError('');
    try{
      const saved=await latest.current.saveScene(name,replace);
      if(saved){remembered.current={...remembered.current,savedFingerprint:sceneFingerprint(saved.layout,saved.config)};views.set(scope,remembered.current);if(mounted.current)setConfirm(null);}
      else if(mounted.current)setError(t('scene.saveFailed'));
    }catch(error){if(mounted.current)setError(String(error));}
    finally{working.current=false;if(mounted.current)setPending('');}
  };
  const submit=({name}:{name:string})=>{
    if(working.current||latest.current.busy)return;
    const clean=name.trim();
    if((latest.current.state?.scenes??[]).some((scene:any)=>scene.name===clean)){setConfirm({kind:'replace',name:clean});return;}
    return save(clean);
  };
  const load=async(name:string)=>{
    if(working.current||latest.current.busy||!latest.current.ready)return;
    working.current=true;setPending('load:'+name);setError('');
    try{const loaded=await latest.current.loadScene(name);if(mounted.current){if(loaded){setConfirm(null);onLoaded();}else setError(t('scene.loadFailed'));}}
    catch(error){if(mounted.current)setError(String(error));}
    finally{working.current=false;if(mounted.current)setPending('');}
  };
  const requestLoad=(name:string)=>{
    const current=latest.current;
    if(working.current||current.busy||!current.ready)return;
    if(current.hasChanges&&sceneFingerprint(current.layout,current.config)!==remembered.current.savedFingerprint){setConfirm({kind:'load',name});return;}
    void load(name);
  };
  const editMembers=(target:string|null,layout:Layout,config:any)=>{
    setError('');setMembers({target,keys:sceneDeviceMembers(layout,config)});
  };
  const picked=members?.target?scenes.find((scene:any)=>scene.name===members.target):null;
  const devices=new Map<string,string>();
  const components:Component[]=[...(picked?.layout.components??[]),...s.layout.components];
  const mappedDevices=new Set(components.filter(component=>component.points.length).map(component=>component.deviceKey));
  for(const component of components){
    const key=component.deviceKey;
    devices.set(key,s.layout.deviceAliases?.[key]??picked?.layout.deviceAliases?.[key]??component.device.name??component.name);
  }
  const saveMembers=async()=>{
    if(!members||working.current)return;
    if(!members.target){s.editConfig({...s.config,group:'all',deviceKeys:members.keys});setMembers(null);return;}
    if(!picked)return;
    working.current=true;setPending('members');setError('');
    try{
      const saved=setSceneDevices(picked,s.layout,members.keys);
      await window.rayloom.studio('scene.save',{...saved,replace:true});
      await s.refresh();
      if(mounted.current)setMembers(null);
    }catch(reason){if(mounted.current)setError(String(reason));}
    finally{working.current=false;if(mounted.current)setPending('');}
  };
  return <Stack gap="xl">
    <Text size="sm" c="dimmed">{t('scene.intro')}</Text>
    <Group><Button variant="light" leftSection={<Layers3 size={16}/>} disabled={blocked||!devices.size} onClick={()=>editMembers(null,s.layout,s.config)}>{t('scene.currentDevices')}</Button></Group>
    <form onSubmit={form.onSubmit(submit)}><Group align="start"><TextInput label={t('scene.name')} aria-label={t('scene.spatialName')} placeholder={t('scene.placeholder')} key={form.key('name')} {...form.getInputProps('name')} maxLength={100} disabled={blocked} style={{flex:1}} maw={420}/><Button type="submit" mt={25} leftSection={<Save size={16}/>} disabled={blocked} loading={pending==='save'}>{t('scene.saveCurrent')}</Button></Group></form>
    {error&&<Alert color="red" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
    {!!scenes.length&&<TextInput aria-label={t('scene.searchLabel')} placeholder={t('scene.search')} leftSection={<Search size={16}/>} value={query} onChange={e=>{const value=e.currentTarget.value;setQuery(value);remembered.current={...remembered.current,query:value};views.set(scope,remembered.current);}}/>}
    <Stack gap="sm" className="ray-scene-list">{visible.map((scene:any)=><Group key={scene.name} justify="space-between" className="ray-scene-row" wrap="wrap"><Group wrap="nowrap" style={{minWidth:0,flex:1}}><Layers3 size={21} style={{flexShrink:0}}/><div style={{minWidth:0}}><Text fw={550} style={{overflowWrap:'anywhere'}}>{scene.name}</Text><Text size="xs" c="dimmed">{t('counts.components',{count:scene.layout.components.length})} · {t('counts.groups',{count:scene.layout.groups.length})}</Text></div></Group><Group gap="xs"><Button variant="default" disabled={blocked} onClick={()=>editMembers(scene.name,scene.layout,scene.config)}>{t('scene.devicesButton')}</Button><Button variant="light" disabled={blocked} loading={pending==='load:'+scene.name} onClick={()=>requestLoad(scene.name)}>{t('scene.load')}</Button></Group></Group>)}</Stack>
    {!visible.length&&<Stack align="center" py="lg"><Layers3 size={28}/><Text c="dimmed" ta="center">{scenes.length?t('scene.noMatch'):t('scene.empty')}</Text>{scenes.length>0&&<Button variant="subtle" onClick={()=>{setQuery('');remembered.current={...remembered.current,query:''};views.set(scope,remembered.current);}}>{t('scene.clearSearch')}</Button>}</Stack>}
    <Button variant="subtle" leftSection={<Layers3 size={16}/>} onClick={onNative} style={{alignSelf:'flex-start'}}>{t('scene.native')}</Button>
    <Divider/><GameIntegration s={s}/>
    <Modal opened={members!==null} onClose={()=>{if(!working.current)setMembers(null);}} title={members?.target?t('scene.devicesIn',{name:members.target}):t('scene.currentDevices')} centered classNames={{root:'rayloom'}} closeOnClickOutside={!pending} closeOnEscape={!pending}>
      <Stack gap="md">
       <Text size="sm" c="dimmed">{t('scene.devicesHelp')}</Text>
       <ScrollArea.Autosize mah={360}><Stack gap="sm">{Array.from(devices,([key,label])=><Checkbox key={key} label={label} checked={members?.keys.includes(key)??false} disabled={!!pending||(!mappedDevices.has(key)&&!members?.keys.includes(key))} onChange={event=>{const enabled=event.currentTarget.checked;setMembers(current=>current?{...current,keys:enabled?[...current.keys,key]:current.keys.filter(item=>item!==key)}:current);}}/>)}</Stack></ScrollArea.Autosize>
       {error&&<Text c="red" size="sm" role="alert">{error}</Text>}
       <Group justify="flex-end"><Button variant="default" disabled={!!pending} onClick={()=>setMembers(null)}>{t('scene.cancel')}</Button><Button loading={pending==='members'} onClick={()=>void saveMembers()}>{t('scene.saveDevices')}</Button></Group>
      </Stack>
    </Modal>
    <Modal opened={confirm!==null} onClose={()=>{if(!working.current)setConfirm(null);}} closeOnEscape={!pending} closeOnClickOutside={!pending} closeButtonProps={{disabled:!!pending}} title={confirm?.kind==='replace'?t('scene.replaceTitle'):t('scene.loadTitle')} centered classNames={{root:'rayloom'}}>
      <Text size="sm">{confirm?.kind==='replace'?t('scene.replaceBody',{name:confirm.name}):t('scene.loadBody',{name:confirm?.name??''})}</Text>
      {error&&<Text c="red" size="sm" mt="md" role="alert">{error}</Text>}
      <Group justify="flex-end" mt="xl"><Button variant="default" disabled={!!pending} onClick={()=>setConfirm(null)}>{confirm?.kind==='load'?t('scene.stay'):t('scene.cancel')}</Button><Button disabled={blocked} loading={!!pending} onClick={()=>{if(confirm)void (confirm.kind==='replace'?save(confirm.name,true):load(confirm.name));}}>{confirm?.kind==='replace'?t('scene.replace'):t('scene.loadDiscard')}</Button></Group>
    </Modal>
  </Stack>;
}

function GameIntegration({s}:{s:StudioController}){
  const t=useTranslations();
  return <RayloomDisclosure title={t('game.section')}><Stack gap="md"><Group><Gamepad2 size={22}/><Title order={3}>{t('game.reaction')}</Title></Group><Text c="dimmed" size="sm">{t('game.help')}</Text><RayloomSwitch label={t('game.enable')} selected={s.config.gameReactive} onChange={value=>s.setField('gameReactive',value)}/><Text size="xs" c="dimmed">{t('game.applyHelp')}</Text><Group><Button variant="light" disabled={s.busy||!s.ready} onClick={()=>void s.run(()=>window.rayloom.studio(s.state?.gameService?.enabled?'game.stop':'game.start'))}>{s.state?.gameService?.enabled?t('game.stop'):t('game.start')}</Button><Button variant="default" disabled={s.busy||!s.ready} leftSection={<Download size={15}/>} onClick={()=>void s.run(async()=>{if(await window.rayloom.studio('game.export'))s.setNotice(t('game.exported'));})}>{t('game.export')}</Button></Group><RayloomDisclosure title={t('game.test')}><Stack gap="md"><Text size="sm">{s.state?.gameService?.enabled?t('game.receiver',{port:s.state.gameService.port}):t('game.disabled')}</Text><Text size="sm">{t('game.sample',{health:Math.round((s.state?.events?.health??1)*100),ammo:Math.round((s.state?.events?.ammo??1)*100)})}</Text><Group><Button variant="default" disabled={s.busy||!s.ready} onClick={()=>void s.run(()=>window.rayloom.studio('game.demo',{event:{name:'health',value:.15}}))}>{t('game.lowHealth')}</Button><Button variant="default" disabled={s.busy||!s.ready} onClick={()=>void s.run(()=>window.rayloom.studio('game.demo',{event:{name:'health',value:1}}))}>{t('game.fullHealth')}</Button></Group></Stack></RayloomDisclosure></Stack></RayloomDisclosure>;
}
