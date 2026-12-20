import {Component as ReactComponent,Suspense,lazy,useEffect,useRef,useState,type ReactNode} from 'react';
import {ActionIcon,Accordion,Alert,Badge,Button,Divider,Group,Loader,Modal,NavLink,Notification,ScrollArea,SegmentedControl,Select,SimpleGrid,Stack,Text,TextInput,Title,Tooltip} from '@mantine/core';
import {ArrowLeft,ArrowRight,Boxes,Check,Code2,Download,Gamepad2,Layers3,Lightbulb,Monitor,Pause,Play,Plus,RefreshCw,Save,Search,Settings2,SlidersHorizontal,Sparkles,Timer,Waves,X} from 'lucide-react';
import {useStudio,type StudioController} from './useStudio';
import {WindowTitlebar} from './WindowTitlebar';
import {FirstRun} from './FirstRun';
import {LocaleProvider,useLocale,type LocaleTranslator} from './useLocale';
import {applyTheme} from './theme-preferences';
import {SpatialCanvas} from './SpatialCanvas';
import {PortInspector} from './PortInspector';
import {GroupsPanel} from './GroupsPanel';
import {EffectParameters} from './EffectParameters';
import {EffectLibrary} from './EffectLibrary';
import {ExtensionsScreen} from './ExtensionsScreen';
import {ScenesScreen} from './ScenesScreen';
import {DevicesScreen} from './DevicesScreen';
import {builtInExtensions} from '../../shared/extension-catalog.mjs';
import {RayloomDisclosure,RayloomSlider} from './StudioControls';
import {isComponentAvailable} from '../../shared/device-visibility.mjs';
import {normalizeSceneConfig} from '../../shared/scene-config.mjs';

const RuntimeSettings=lazy(()=>import('./RuntimeSettings').then(m=>({default:m.RuntimeSettings})));
const CanvasEffectEditor=lazy(()=>import('./CanvasEffectEditor').then(m=>({default:m.CanvasEffectEditor})));
const NativeSceneEditor=lazy(()=>import('./NativeSceneEditor').then(m=>({default:m.NativeSceneEditor})));
const PluginPanel=lazy(()=>import('./PluginPanels').then(m=>({default:m.PluginPanel})));
const VisualMapPanel=lazy(()=>import('./VisualMapPanel').then(m=>({default:m.VisualMapPanel})));
const DeviceLayoutDialog=lazy(()=>import('./DeviceLayoutDialog').then(m=>({default:m.DeviceLayoutDialog})));
type Tab='light'|'devices'|'groups'|'scenes'|'editor'|'extensions'|'settings'|'native'|'plugin'|'map';
const nav=[{id:'light',label:'light',icon:Lightbulb},{id:'devices',label:'devices',icon:Monitor},{id:'scenes',label:'scenes',icon:Layers3},{id:'editor',label:'create',icon:Code2},{id:'extensions',label:'extensions',icon:Boxes}] as const;
class ScreenBoundary extends ReactComponent<{children:ReactNode;onBack:()=>void;t:LocaleTranslator},{error:string}>{
 state={error:''};static getDerivedStateFromError(error:Error){return {error:error.message};}
 render(){const {t,onBack,children}=this.props;return this.state.error?<Alert color="red" title={t('screen.error')}><Text size="sm">{t('screen.recover')}</Text><Button mt="md" variant="light" onClick={onBack}>{t('screen.back')}</Button><Accordion mt="md"><Accordion.Item value="details"><Accordion.Control>{t('screen.details')}</Accordion.Control><Accordion.Panel>{this.state.error}</Accordion.Panel></Accordion.Item></Accordion></Alert>:children;}
}

export function RayloomApp(){
 const language=useLocale();const {t,dir}=language;
 const s=useStudio(t);const [tab,setTab]=useState<Tab>('light'),[plugin,setPlugin]=useState(''),[nativeTab,setNativeTab]=useState('effects'),[expanded,setExpanded]=useState(false),[inspectorMode,setInspectorMode]=useState('effect'),[devicesOpen,setDevicesOpen]=useState(false);
 const [availableUpdate,setAvailableUpdate]=useState<{version:string;external:boolean}|null>(null);
 const [layoutTarget,setLayoutTarget]=useState('');
 const layoutOpener=useRef<HTMLButtonElement|null>(null);
 const mode=s.state?.mode??s.snapshot.mode??'hardware';
 useEffect(()=>{setLayoutTarget('');},[mode]);
 // Restore the trigger after the layout dialog's portal unmounts.
 useEffect(()=>{
  if(layoutTarget)return;
  const opener=layoutOpener.current;
  layoutOpener.current=null;
  if(opener?.isConnected)opener.focus({preventScroll:true});
 },[layoutTarget]);
 const viewport=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!s.ready)return;let active=true;void window.rayloom.plugin('skin','config.get').then(config=>{if(active&&config?.load_at_startup)applyTheme(config);}).catch(()=>{});return()=>{active=false;};},[s.ready,s.state?.mode]);
 useEffect(()=>{if(!s.notice)return;const timeout=setTimeout(()=>s.setNotice(''),7000);return()=>clearTimeout(timeout);},[s.notice]);
 useEffect(()=>window.rayloom.onUpdateAvailable(result=>{if(result?.latest)setAvailableUpdate({version:String(result.latest),external:result.kind==='release-page'});}),[]);
 const choose=(next:Tab)=>{setTab(next);s.setNotice('');viewport.current?.scrollTo({top:0});};
 const chooseComponent=(id:string)=>{s.setSelected(id);setInspectorMode(id?'device':'effect');};
 const openLayout=(id:string,opener:HTMLButtonElement)=>{layoutOpener.current=opener;setLayoutTarget(id);};
 const openNative=(section='effects')=>{setNativeTab(section);choose('native');};
 const selected=s.layout.components.find(c=>c.id===s.selected),device=selected?s.liveDevices.get(selected.deviceKey):undefined;
 const layoutComponent=s.layout.components.find(c=>c.id===layoutTarget),layoutDevice=layoutComponent?s.liveDevices.get(layoutComponent.deviceKey):undefined;
 const inspector=selected?<PortInspector key={selected.id} component={selected} device={isComponentAvailable(selected,device)?device:undefined} layout={s.layout} onCalibrationApplied={s.adoptLayout} onChange={s.update} onGroupsChange={groups=>s.edit({...s.layout,groups})} onSplit={part=>s.split(selected,part)} onBack={()=>chooseComponent('')} onIdentify={(led,color)=>s.identify(selected.id,led,color)} onEditLayout={opener=>openLayout(selected.id,opener)} onSaveTemplate={async()=>{await window.rayloom.studio('template.save',{component:selected.id,layout:s.layout,points:selected.points,name:selected.name,replace:false});}} templates={s.templates} run={s.run} busy={s.busy}/>:null;
 const activeNav=tab==='groups'?'devices':['native','plugin','map'].includes(tab)?'extensions':tab;
 const title=tab==='light'?t('desk'):tab==='groups'?t('groups'):tab==='native'?t('builtInScene'):tab==='plugin'?t(builtInExtensions.find((p:{id:string;titleKey:string})=>p.id===plugin)?.titleKey??'extensionSettings'):tab==='map'?t('maps'):t(nav.find(n=>n.id===tab)?.label??'settings');
 const status=t(s.snapshot.error?'deviceError':!s.ready?'discovering':s.running?'playing':'paused');
 return <LocaleProvider value={t}><div className="rayloom studio" data-ui="mantine">
  <WindowTitlebar onError={s.setNotice}/>
  <FirstRun mode={mode} ready={s.ready} t={t} dir={dir}/>
  <aside className="ray-navigation studio-nav" aria-label={t('navigation')}>
   <Stack gap={6} className="ray-nav-items">{nav.map(n=><NavLink component="button" key={n.id} label={t(n.label)} leftSection={<n.icon size={20}/>} active={activeNav===n.id} onClick={()=>choose(n.id)}/>)}</Stack>
   <div className="ray-nav-bottom"><NavLink component="button" label={t('settings')} leftSection={<Settings2 size={19}/>} active={tab==='settings'} onClick={()=>choose('settings')}/></div>
  </aside>
  <ScrollArea className="ray-content" viewportRef={viewport} type="auto" scrollbarSize={5} offsetScrollbars={false}>
   <main className={'ray-main'+(tab==='light'?' is-workspace':'')}>
    <Group justify="space-between" gap="md" className="ray-page-heading"><Group gap="xl"><Title order={1}>{title}</Title>{tab==='light'&&<Text className="ray-live-status" size="sm"><span className={s.running?'live-dot active':'live-dot'}/>{status}</Text>}</Group>{tab==='light'&&<Button variant="subtle" color="gray" leftSection={<Monitor size={17}/>} onClick={()=>setDevicesOpen(true)}>{t('counts.devices',{count:s.devices.length})}</Button>}{['native','plugin','map'].includes(tab)&&<Button variant="subtle" leftSection={<ArrowLeft size={16}/>} onClick={()=>choose('extensions')}>{t('backToExtensions')}</Button>}</Group>
    {availableUpdate&&tab!=='settings'&&<Alert color="ray" mb="md" dir={dir} title={t('available',{version:availableUpdate.version})}><Group justify="space-between" align="center">{!availableUpdate.external&&<Text size="sm">{t('updateReady')}</Text>}<Button size="xs" variant="light" onClick={()=>choose('settings')}>{t('updates')}</Button></Group></Alert>}
    {(s.snapshot.error||s.state?.error)&&<Alert color="red" mb="md" role="alert">{s.snapshot.error||s.state.error}</Alert>}
    {s.state?.mode==='virtual'&&<Text className="ray-virtual-note" size="xs" mb="md">{t('virtualStudio')} <Button variant="transparent" size="compact-xs" onClick={()=>choose('settings')}>{t('change')}</Button></Text>}
    {!!s.state?.warnings?.length&&<Alert color="yellow" mb="md" title={t('incompleteDevices')}><Text size="sm">{s.state.warnings[0]}</Text><Button variant="subtle" size="compact-sm" onClick={()=>choose('devices')}>{t('checkDevices')}</Button></Alert>}
    <ScreenBoundary key={tab+plugin} t={t} onBack={()=>choose('light')}><Suspense fallback={<Group justify="center" mih={220}><Loader size="sm"/><Text c="dimmed">{t('loadingScreen')}</Text></Group>}>
    {tab==='light'&&<>
     <div className="ray-workspace-grid">
      <section className="ray-space-column" aria-label={t('space')}>
       <Group className="ray-space-toolbar" gap="lg" wrap="nowrap"><div className="ray-target"><Select aria-label={t('lightingGroup')} value={s.config.group} onChange={value=>value&&s.setField('group',value)} data={s.layout.groups.map(g=>({value:g.id,label:g.name}))} leftSection={<Layers3 size={16}/>} allowDeselect={false}/><Button variant="transparent" size="compact-xs" onClick={()=>choose('groups')}>{t('editGroups')}</Button></div><div className="ray-brightness"><RayloomSlider label={t('brightness')} value={s.config.brightness} suffix="%" onChange={value=>s.setField('brightness',value)}/></div></Group>
       <SpatialCanvas layout={s.layout} selected={s.selected} onSelect={chooseComponent} onChange={s.update} devices={s.snapshot.devices} inspector={inspector} onExpandedChange={setExpanded} onSave={()=>void s.run(s.save,t('layoutSaved'))} dirty={s.dirty} busy={s.busy} feedback={s.notice?{text:s.notice}:undefined}/>
       <Group justify="space-between" className="ray-space-save"><Text size="xs" c="dimmed">{t(s.dirty?'layoutChanged':'layoutSaved')} · {t('counts.components',{count:s.layout.components.length})}</Text><Button variant="subtle" size="compact-sm" disabled={!s.dirty||s.busy} leftSection={<Save size={14}/>} onClick={()=>void s.run(s.save,t('layoutSaved'))}>{t('saveLayout')}</Button></Group>
      </section>
      {!expanded&&<aside className="ray-inspector" aria-label={t('selection')}>
       {selected&&<SegmentedControl fullWidth mb="lg" value={inspectorMode} onChange={setInspectorMode} data={[{value:'effect',label:t('effect')},{value:'device',label:t('device')}]}/>}
       <ScrollArea className="ray-inspector-scroll" type="auto" scrollbarSize={4}><div className="ray-inspector-body">{selected&&inspectorMode==='device'?inspector:<EffectParameters effectId={s.config.effect} config={s.config} catalog={s.catalog} plugins={s.state?.plugins??[]} onChange={s.editConfig} onAdvanced={()=>openNative()}/>}</div></ScrollArea>
       <div className="ray-apply-panel"><Text size="xs" c="dimmed" mb={10}>{t(s.nativeRunning?'nativeRunning':s.busy?'applying':s.hasChanges&&s.state?.running?'dirty':'applyHint')}</Text><Group wrap="nowrap" gap="xs"><Button className="ray-primary-apply" fullWidth size="md" leftSection={<Play size={19}/>} disabled={!s.ready||s.busy||!s.groupComponents.length} loading={s.busy} onClick={()=>void s.play()}>{t('applyLighting')}</Button><Tooltip label={t('pauseLighting')}><ActionIcon size={44} variant="light" color="gray" aria-label={t('stopLighting')} disabled={!s.running||s.busy} onClick={()=>void s.stop()}><Pause size={20}/></ActionIcon></Tooltip></Group></div>
      </aside>}
     </div>
     <div className="ray-effect-dock"><EffectLibrary compact value={s.config.effect} onChange={value=>{s.setField('effect',value);setInspectorMode('effect');}} catalog={s.catalog} plugins={s.state?.plugins??[]} config={s.config}/></div>
    </>}
    {tab==='devices'&&<DevicesScreen key={mode} s={s} onGroups={()=>choose('groups')} onLayout={openLayout} onInspect={id=>{chooseComponent(id);choose('light');}}/>}
    {tab==='groups'&&<><Button variant="subtle" mb="lg" leftSection={<ArrowLeft size={15}/>} onClick={()=>choose('devices')}>{t('backToDevices')}</Button><GroupsPanel key={s.state?.mode??s.snapshot.mode??'hardware'} draftScope={s.state?.mode??s.snapshot.mode??'hardware'} layout={s.layout} onChange={s.edit} onSave={s.save} onRemove={s.removeGroup} activeGroup={s.config.group} onActivate={id=>{s.setField('group',id);choose('light');}} busy={s.busy}/></>}
    {tab==='scenes'&&<ScenesScreen key={s.state?.mode??s.snapshot.mode??'hardware'} s={s} onLoaded={()=>choose('light')} onNative={()=>openNative('scenes')}/>}
    {tab==='editor'&&<CanvasEffectEditor layout={s.layout} config={normalizeSceneConfig(s.config)} onBack={()=>choose('light')}/>}
     {tab==='extensions'&&<ExtensionsScreen s={s} onOpen={id=>{if(id==='effects')openNative();else if(id==='visual-map')choose('map');else{setPlugin(id);choose('plugin');}}} onCreate={()=>choose('editor')} onEffects={()=>choose('light')}/>}
    {tab==='plugin'&&<PluginPanel key={mode+':'+plugin} id={plugin} mode={mode} devices={s.snapshot.devices} notify={s.setNotice}/>}
    {tab==='map'&&<VisualMapPanel key={s.state?.mode??s.snapshot.mode??'hardware'} draftScope={s.state?.mode??s.snapshot.mode??'hardware'} devices={s.snapshot.devices} notify={s.setNotice}/>}
    {tab==='native'&&<NativeSceneEditor key={nativeTab} initialTab={nativeTab} onBack={()=>choose('light')}/>}
    {tab==='settings'&&<SettingsScreen s={s} language={language} onTheme={()=>{setPlugin('skin');choose('plugin');}} onNativeSettings={()=>openNative('settings')}/>}
    </Suspense></ScreenBoundary>
   </main>
  </ScrollArea>
  <Modal opened={devicesOpen} onClose={()=>setDevicesOpen(false)} title={t('workspaceDevices')} size="md" className="rayloom"><Stack gap={0}>{s.layout.components.filter(c=>isComponentAvailable(c,s.liveDevices.get(c.deviceKey))).map(c=><Button key={c.id} variant="subtle" color="gray" justify="space-between" h="auto" py="sm" rightSection={<ArrowRight size={16}/>} onClick={()=>{chooseComponent(c.id);setDevicesOpen(false);choose('light');}}>{c.name}</Button>)}<Divider my="sm"/><Button variant="light" onClick={()=>{setDevicesOpen(false);choose('devices');}}>{t('allDevices')}</Button></Stack></Modal>
  {layoutComponent&&<Suspense fallback={<Modal opened returnFocus={false} onClose={()=>setLayoutTarget('')} title={t('deviceLayout')} classNames={{root:'rayloom'}} zIndex={1300}><Loader size="sm"/></Modal>}><DeviceLayoutDialog key={mode+':'+layoutComponent.id} component={layoutComponent} layout={s.layout} device={layoutDevice} templates={s.templates} busy={s.busy} onClose={()=>setLayoutTarget('')} onApply={(points,expected,source)=>s.applyDeviceLayout(layoutComponent.id,points,expected,source)} onSaveTemplate={async(name,points,replace)=>{const draft={...s.layout,components:s.layout.components.map(c=>c.id===layoutComponent.id?{...c,points}:c)};await window.rayloom.studio('template.save',{component:layoutComponent.id,layout:draft,points,name,replace});void s.refresh().catch(()=>{});}} onIdentify={layoutDevice?led=>s.identifyPort(layoutComponent.id,led):undefined}/></Suspense>}
  {s.notice&&!expanded&&<Notification className="ray-notice" role="status" title="Rayloom" onClose={()=>s.setNotice('')} withBorder>{s.notice}</Notification>}
 </div></LocaleProvider>;
}



function UpdateSettings({t,dir}:{t:LocaleTranslator;dir:'ltr'|'rtl'}){
 const [status,setStatus]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const action=async(method:'check'|'apply'|'open-release')=>{setBusy(true);setError('');try{const next=await window.rayloom.update(method);if(method!=='open-release')setStatus(next);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
 useEffect(()=>{void action('check');return window.rayloom.onUpdateAvailable(value=>setStatus(value));},[]);
 const message=status?.status==='available'?t('available',{version:String(status.latest)}):t(status?.status==='launching'?'installing':status?.status==='no-release'?'noRelease':status?.status==='current'?'current':'checking');
 const external=status?.kind==='release-page';
 return <section dir={dir}><Group justify="space-between" align="center"><div><Title order={2}>{t('updates')}</Title><Text size="sm" c="dimmed" mt="xs">{t('updateHelp')}</Text></div><Button variant="default" leftSection={<RefreshCw size={16}/>} disabled={busy} onClick={()=>void action('check')}>{t('check')}</Button></Group><Text size="sm" mt="md">{message}</Text>{error&&<Alert color="red" mt="sm" title={t('failed')}>{error}</Alert>}{status?.status==='available'&&<Button mt="md" loading={busy} onClick={()=>void action(external?'open-release':'apply')}>{t(external?'openRelease':'apply')}</Button>}</section>;
}
function SettingsScreen({s,language,onTheme,onNativeSettings}:{s:StudioController;language:ReturnType<typeof useLocale>;onTheme:()=>void;onNativeSettings:()=>void}){
 const {t}=language;
 const [exporting,setExporting]=useState(false),[exported,setExported]=useState(''),[exportError,setExportError]=useState('');
 const exportSettings=async()=>{
  setExporting(true);setExported('');setExportError('');
  try{
   const result=await window.rayloom.studio('profile.export');
   if(result?.path)setExported(result.path);
  }catch{setExportError(t('profileTransfer.failed'));}
  finally{setExporting(false);}
 };
 const animations=s.state?.deviceAnimations??[];
 const deviceFps=Number(s.state?.metrics?.deviceAnimationFps??0);
 return <Stack gap="xl" maw={980}>
  <Select label={t('language')} value={language.choice} onChange={value=>value&&language.select(value)} data={language.options} allowDeselect={false}/>
  <RuntimeSettings/>
  <Divider/>
  <section>
   <Title order={2}>{t('profileTransfer.title')}</Title>
   <Text size="sm" c="dimmed" mt="xs">{t('profileTransfer.help')}</Text>
   <Button mt="md" variant="default" leftSection={<Download size={16}/>} loading={exporting} onClick={()=>void exportSettings()}>{t('profileTransfer.export')}</Button>
   {exportError&&<Alert mt="sm" color="red" role="alert">{exportError}</Alert>}
   {exported&&<Text mt="sm" size="sm" role="status" style={{overflowWrap:'anywhere'}}>{t('profileTransfer.saved',{path:exported})}</Text>}
  </section>
  <Divider/>
  <UpdateSettings t={t} dir={language.dir}/>
  <Divider/>
  <section>
   <Title order={2} mb="lg">{t('settings.interface')}</Title>
   <Group align="end">
    <Select label={t('settings.hardwareMode')} value={s.state?.mode??'hardware'} onChange={value=>value&&void s.changeMode(value)} disabled={s.busy||s.snapshot.starting} allowDeselect={false} data={[{value:'hardware',label:t('settings.physical')},{value:'virtual',label:t('settings.virtual')}]}/>
    <Button variant="default" onClick={onTheme}>{t('settings.theme')}</Button>
   </Group>
   <RayloomDisclosure title={t('settings.playbackQuality')}>
    <Select label={t('settings.targetRate')} aria-label={t('settings.targetRateAria')} value={String(s.config.fps)} onChange={value=>value&&s.setField('fps',Number(value))} data={[...new Set<number>([30,60,90,120,s.config.fps])].sort((a,b)=>a-b).map(fps=>({value:String(fps),label:fps+' FPS'}))}/>
    <Text size="sm" c="dimmed" my="md">{t('settings.speedHelp')}</Text>
    {animations.length?<><Text size="xs" c="dimmed">{animations.map((animation:any)=>animation.device.name).join(', ')} · {deviceFps.toFixed(1)} {t('settings.onDevice')}</Text><Text size="xs" c="dimmed">{t('settings.deviceLoop')}</Text></>:
     <Text size="xs" c="dimmed">{t('settings.liveUpdates',{fps:Number(s.state?.metrics?.achievedFps??0).toFixed(1)})}</Text>}
   </RayloomDisclosure>
   <RayloomDisclosure title={t('settings.effectLibrary')}><Button variant="light" onClick={onNativeSettings}>{t('settings.configureLibrary')}</Button></RayloomDisclosure>
  </section>
  <Divider/>
  <section>
   <Title order={2}>{t('settings.about')}</Title>
   <Text size="sm" c="dimmed" mt="sm">{t('settings.aboutHelp')}</Text>
   <RayloomDisclosure title={t('settings.credits')}>
    <Text size="sm">{t('settings.creditsOpenRgb')}</Text>
    <Text size="sm" c="dimmed" mt="sm">{t('settings.creditsDetails',{core:s.snapshot.status?.upstream??'OpenRGB',api:s.snapshot.status?.pluginApi??'—',qt:s.snapshot.status?.qt??'—'})}</Text>
   </RayloomDisclosure>
  </section>
 </Stack>;
}
