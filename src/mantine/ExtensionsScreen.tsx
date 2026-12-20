import {useEffect,useState} from 'react';
import {useTranslations} from './useLocale';
import {ActionIcon,Accordion,Alert,Badge,Button,Card,Group,SimpleGrid,Stack,Tabs,Text,TextInput,ThemeIcon,Title,Tooltip} from '@mantine/core';
import {ArrowRight,Boxes,Code2,Layers3,Monitor,Palette,Plus,RefreshCw,Search,Sparkles,Timer,Waves} from 'lucide-react';
import {builtInExtensions,matchesExtension,nativeExtensionState} from '../../shared/extension-catalog.mjs';
import type {StudioController} from './useStudio';
import type {SensorProviderStatus} from '../types';

const icons:Record<string,typeof Sparkles>={effects:Sparkles,map:Layers3,hardware:Monitor,schedule:Timer,events:Code2,network:Waves,theme:Palette};
const builtinCatalog:{id:string;nativeId:string;titleKey:string;descriptionKey:string;icon:string}[]=builtInExtensions;
// Keep the catalog position when an extension opens in the same shell.
let catalogView={tab:'all',query:''};
export function ExtensionsScreen({s,onOpen,onCreate,onEffects}:{s:StudioController;onOpen:(id:string)=>void;onCreate:()=>void;onEffects:()=>void}){
 const t=useTranslations();
  const [tab,setTab]=useState(catalogView.tab),[query,setQuery]=useState(catalogView.query);
  const [sensorProviderStatus,setSensorProviderStatus]=useState<SensorProviderStatus|null>(null);
  const windowsHardware=window.rayloom.platform==='win32'&&(s.state?.mode??s.snapshot.mode)==='hardware';
  useEffect(()=>{
    if(!windowsHardware){setSensorProviderStatus(null);return;}
    let active=true;
    void window.rayloom.sensorProvider('status').then(status=>{if(active)setSensorProviderStatus(status);}).catch(()=>{});
    return()=>{active=false;};
  },[windowsHardware]);
  const changeTab=(value:string|null)=>{if(value){catalogView.tab=value;setTab(value);}};
  const changeQuery=(value:string)=>{catalogView.query=value;setQuery(value);};
  const builtins=builtinCatalog.map(p=>({...p,title:t(p.titleKey),description:t(p.descriptionKey)})).filter(p=>matchesExtension(query,p.title,p.description));
  const packages=(s.state?.plugins??[]).filter((p:any)=>matchesExtension(query,p.name,p.description,p.author,...p.effects.map((e:any)=>e.name)));
  const count=(tab==='packages'?0:builtins.length)+(tab==='builtins'?0:packages.length);
  return <Stack gap="xl">
    <Group justify="space-between" align="start">
      <Text c="dimmed" size="sm" maw={520}>{t('ext.intro')}</Text>
      <Group gap="xs"><Button variant="light" leftSection={<Plus size={16}/>} disabled={s.busy||!s.ready} onClick={()=>void s.run(async()=>{const result=await window.rayloom.studio('plugins.install');if(result!==null)s.setNotice(t('ext.installedNotice'));return result;})}>{t('ext.install')}</Button><Tooltip label={t('ext.reloadList')}><ActionIcon variant="default" size="lg" aria-label={t('ext.reload')} disabled={s.busy||!s.ready} onClick={()=>void s.run(()=>window.rayloom.studio('plugins.reload'))}><RefreshCw size={16}/></ActionIcon></Tooltip></Group>
    </Group>
    <TextInput aria-label={t('ext.searchLabel')} placeholder={t('ext.search')} leftSection={<Search size={16}/>} value={query} onChange={e=>changeQuery(e.currentTarget.value)} rightSection={query?<ActionIcon variant="subtle" aria-label={t('ext.clearSearchLabel')} onClick={()=>changeQuery('')}>×</ActionIcon>:undefined}/>
    <Tabs value={tab} onChange={changeTab}>
      <Tabs.List aria-label={t('ext.type')}><Tabs.Tab value="all">{t('ext.all')}</Tabs.Tab><Tabs.Tab value="builtins">{t('ext.builtins')}</Tabs.Tab><Tabs.Tab value="packages">{t('ext.packages')}</Tabs.Tab></Tabs.List>
      {['all','builtins','packages'].map(section=><Tabs.Panel key={section} value={section} pt="xl">
        {section===tab&&<>
          {!!count&&<SimpleGrid cols={{base:1,sm:2,lg:3}} spacing="lg">
            {tab!=='packages'&&builtins.map(p=>{
              const Icon=icons[p.icon]??Boxes,status=nativeExtensionState(p,s.snapshot,windowsHardware?sensorProviderStatus:null,t);
              return <Card key={p.id} className="ray-extension-card" withBorder radius="lg" padding="lg">
                <Group justify="space-between"><ThemeIcon size={42} radius="md" variant="light" color="lime"><Icon size={23}/></ThemeIcon><Badge variant="light" color={status.color}>{status.label}</Badge></Group>
                <Title order={3} fz="md" mt="md">{p.title}</Title><Text size="sm" c="dimmed" mt="xs" className="ray-extension-description">{p.description}</Text>
                {status.detail&&<Text size="xs" c="dimmed" mt="sm">{status.detail}</Text>}
                <Group justify="space-between" mt="lg"><Text size="xs" c="dimmed">{t('ext.builtInLabel')}{status.version?' · '+status.version:''}</Text><Button aria-label={t('ext.configureName',{name:p.title})} size="compact-sm" variant="subtle" rightSection={<ArrowRight size={15}/>} disabled={!status.available && !(p.id==='hardware-sync' && window.rayloom.platform==='win32')} onClick={()=>onOpen(p.id)}>{t('ext.configure')}</Button></Group>
              </Card>;
            })}
            {tab!=='builtins'&&packages.map((p:any)=><Card key={p.id} className="ray-extension-card" withBorder radius="lg" padding="lg">
              <Group justify="space-between"><ThemeIcon size={42} radius="md" variant="light" color="lime"><Boxes size={23}/></ThemeIcon><Badge variant="light">{t('ext.installed')}</Badge></Group>
              <Title order={3} fz="md" mt="md">{p.name}</Title><Text size="sm" c="dimmed" mt="xs" className="ray-extension-description">{p.description||t('ext.defaultDescription')}</Text>
              <Text size="xs" c="dimmed" mt="sm">{t('ext.contents',{effects:p.effects.length,matrices:p.templates?.length??0})}</Text>
              <Group justify="space-between" mt="lg"><Text size="xs" c="dimmed">{p.author||t('ext.unknownAuthor')} · {p.version}</Text>{p.effects.length>0&&<Button size="compact-sm" variant="subtle" rightSection={<ArrowRight size={15}/>} onClick={onEffects}>{t('ext.effectsLink')}</Button>}</Group>
              {p.license&&<Text size="xs" c="dimmed" mt="xs">{t('ext.license',{license:p.license})}</Text>}
            </Card>)}
          </SimpleGrid>}
          {!count&&<Stack align="center" py="xl" gap="sm"><Boxes size={30}/><Text fw={500}>{query?t('ext.noMatch'):t('ext.noPackages')}</Text><Text size="sm" c="dimmed" ta="center">{query?t('ext.refineSearch'):t('ext.installHelp')}</Text>{query&&<Button variant="subtle" onClick={()=>changeQuery('')}>{t('ext.clearSearch')}</Button>}</Stack>}
        </>}
      </Tabs.Panel>)}
    </Tabs>
    {s.state?.pluginErrors?.map((p:any)=><Alert color="red" key={p.folder} title={t('ext.loadError')}><Text size="sm">{p.folder}: {p.error}</Text><Text size="sm" mt="xs">{t('ext.reloadHelp')}</Text></Alert>)}
    <Accordion variant="separated"><Accordion.Item value="authors"><Accordion.Control icon={<Code2 size={19}/>}>{t('ext.authors')}</Accordion.Control><Accordion.Panel><Stack gap="md"><Text size="sm">{t('ext.authorsIntro')}</Text><Text size="sm" c="dimmed">{t('ext.authorsHelp')}</Text><Button variant="light" leftSection={<Code2 size={16}/>} style={{alignSelf:'flex-start'}} onClick={onCreate}>{t('ext.create')}</Button></Stack></Accordion.Panel></Accordion.Item></Accordion>
  </Stack>;
}
