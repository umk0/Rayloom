import {useEffect, useRef, useState} from 'react';
import {Accordion, Alert, Badge, Button, Group, Loader, Paper, Stack, Switch, Text, Title} from '@mantine/core';
import {CheckCircle2, Cpu, MemoryStick, Power, RefreshCw} from 'lucide-react';
import {cleanPanelError} from '../../shared/panel-session.mjs';
import {localizeError} from '../../shared/localized-errors.mjs';
import {useTranslations} from './useLocale';
import './panels.css';

type RuntimeState = {ready:boolean; changing?:boolean; error?:string; mode:string; settings:{autoStart:boolean; elevatedStartup?:boolean}; startupApprovalCurrent?:boolean; hardware?:{starting?:boolean; elevated?:boolean; i2cBusCount?:number}; memory?:{rss:number}; pid?:number; htmlRenderer?:boolean};
const cleanError = cleanPanelError;

export function RuntimeSettings() {
  const t=useTranslations();
  const windows = window.rayloom.platform === 'win32';
  const [runtime, setRuntime] = useState<RuntimeState|null>(null);
  const [loadError, setLoadError] = useState(''), [actionError, setActionError] = useState('');
  const [pending, setPending] = useState(''), [notice, setNotice] = useState(''),[quitting,setQuitting]=useState(false);
  const mounted = useRef(false), revision = useRef(0), changing = useRef(false), refreshing = useRef(false);
  const refresh = async (required = false) => {
    if (!required && (changing.current || refreshing.current)) return;
    const token = revision.current; refreshing.current = true;
    try {
      const next = await window.rayloom.studio('runtime.status') as RuntimeState;
      if (mounted.current && token === revision.current) { setRuntime(next); setLoadError(''); }
      return next;
    } catch (error) {
      if (mounted.current && token === revision.current) setLoadError(cleanError(error));
      if (required) throw error;
    } finally { refreshing.current = false; }
  };
  useEffect(() => {
    mounted.current = true; void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => { mounted.current = false; revision.current++; clearInterval(timer); };
  }, []);
  const apply = async (method:string, args:Record<string, unknown>, label:string, success:string, confirm:(state:RuntimeState)=>boolean) => {
    if (changing.current) return;
    changing.current = true; revision.current++; setPending(label); setActionError(''); setNotice('');
    try {
      const result = await window.rayloom.studio(method, args) as RuntimeState; revision.current++;
      const confirmed = result?.ready && result.hardware && !result.changing && confirm(result) ? result : await refresh(true);
      if (!confirmed?.ready || confirmed.changing) throw Error(t('runtime.changePending'));
      if (!confirm(confirmed)) throw Error(t('runtime.changeUnconfirmed'));
      if (mounted.current) { setRuntime(confirmed); setLoadError(''); setNotice(success); }
    } catch (error) {
      if (mounted.current) setActionError(cleanError(error));
      revision.current++; await refresh(true).catch(() => {});
    } finally { changing.current = false; if (mounted.current) setPending(''); }
  };
  const quit=async()=>{if(changing.current)return;changing.current=true;setQuitting(true);setActionError('');try{await window.rayloom.window('quit');}catch(error){if(mounted.current)setActionError(cleanError(error));}finally{changing.current=false;if(mounted.current)setQuitting(false);}};
  const virtual = runtime?.mode === 'virtual', busy = !!pending || quitting || runtime?.changing === true;
  const ready = runtime?.ready === true && !runtime.hardware?.starting;
  const granted = ready && runtime?.hardware?.elevated === true;
  const accessKnown = ready && typeof runtime?.hardware?.elevated === 'boolean';
  const automatic = runtime?.settings.autoStart === true;
  const savedAccess = automatic && runtime?.settings.elevatedStartup === true;
  const approvalExpired = savedAccess && runtime?.startupApprovalCurrent === false;
  const disabled = !windows || busy || virtual || !ready || !!loadError;
  const saveStartup = (enabled:boolean) => void apply(
    enabled && granted ? 'runtime.elevate' : 'runtime.settings',
    enabled && granted ? {autoStart:true} : {settings:{autoStart:enabled}},
    enabled ? t('runtime.enabling') : t('runtime.disabling'),
    enabled ? t('runtime.enabledNotice') : t('runtime.disabledNotice'),
    state => state.settings.autoStart === enabled && (!enabled || !granted || state.settings.elevatedStartup === true)
  );
  const allowMemory = (remember:boolean) => void apply('runtime.elevate', {autoStart:remember}, t('runtime.memoryPending'),
    remember ? t('runtime.memorySaved') : t('runtime.memoryGranted'),
    state => state.hardware?.elevated === true && (!remember || (state.settings.autoStart && state.settings.elevatedStartup === true))
  );
  return <Stack className="rayloom-runtime" gap="lg">
    <div><Title order={2}>{t('runtime.title')}</Title><Text c="dimmed" mt={6}>{t('runtime.intro')}</Text></div>
    {(loadError || actionError) && <Alert color="red" title={t('runtime.settingsFailed')} role="alert"><Text size="sm">{localizeError(actionError || loadError,t)}</Text><Button mt="sm" variant="light" color="red" disabled={busy} leftSection={<RefreshCw size={15}/>} onClick={() => void refresh()}>{t('runtime.refresh')}</Button></Alert>}
    {pending && <Alert title={pending} icon={<Loader size={18}/>} role="status"><Text size="sm">{t('runtime.confirmWindows')}</Text></Alert>}
    {notice && !pending && <Alert color="green" icon={<CheckCircle2 size={18}/>} role="status">{notice}</Alert>}
    {!runtime ? <Group role="status"><Loader size="sm"/><Text>{t('runtime.settingsLoading')}</Text></Group> : <>
      <Paper withBorder p="lg" radius="lg" className="rayloom-setting-card"><Cpu size={22}/><Stack gap={6}>
        <Title order={3}>{t('runtime.afterClose')}</Title><Text c="dimmed">{t('runtime.closeHelp')}</Text>
        <Text size="sm" c={runtime.error ? 'red' : ready ? 'ray' : 'dimmed'} role="status">{runtime.error ? (t('runtime.attention')+" ") + localizeError(runtime.error,t) : !ready ? t('runtime.restore') : t('runtime.ready')}</Text>
      </Stack></Paper>
      <Paper withBorder p="lg" radius="lg" className="rayloom-setting-card"><Power size={22}/><Stack gap="md">
        <Group justify="space-between" align="flex-start"><div><Title order={3}>{t('runtime.startup')}</Title><Text c="dimmed" mt={6}>{windows ? t('runtime.startupHelp') : t('runtime.startupWindows')}</Text></div><Badge variant="light" color={approvalExpired ? 'yellow' : automatic ? 'ray' : 'gray'}>{approvalExpired ? t('runtime.approvalNeeded') : automatic ? t('runtime.on') : t('runtime.off')}</Badge></Group>
        <Switch checked={windows && automatic} disabled={disabled} onChange={event => saveStartup(event.currentTarget.checked)} label={windows ? t('startup') : t('runtime.signIn')}/>
        {virtual && <Text c="dimmed" size="sm">{t('runtime.virtualStartup')}</Text>}
        {windows && !virtual && automatic && !savedAccess && <Text c="dimmed" size="sm">{t('runtime.memoryBelow')}</Text>}
      </Stack></Paper>
      <Paper withBorder p="lg" radius="lg" className="rayloom-setting-card"><MemoryStick size={22}/><Stack gap="md">
        <div><Title order={3}>{t('runtime.rgbMemory')}</Title><Text c="dimmed" mt={6}>{windows ? t('runtime.memoryHelp') : t('runtime.accessWindows')}</Text></div>
        <Text size="sm" c={granted ? 'ray' : 'dimmed'} role="status">{!windows ? t('runtime.unsupported') : virtual ? t('runtime.realDevices') : !accessKnown ? t('runtime.accessChecking') : granted ? t('runtime.accessGranted') : t('runtime.accessDenied')}</Text>
        {windows && !virtual && <>
          {!granted && !approvalExpired && <div><Button variant="light" disabled={disabled || !accessKnown} onClick={() => allowMemory(automatic)}>{t('runtime.grant')}</Button><Text c="dimmed" size="sm" mt="sm">{automatic ? t('runtime.saveAtSignIn') : t('runtime.separateOptions')} {t('runtime.briefPause')}</Text></div>}
          {granted && !savedAccess && <div><Text c="dimmed" size="sm">{automatic ? t('runtime.saveAccess') : t('runtime.enableForAccess')}</Text>{automatic && <Button mt="sm" variant="light" disabled={disabled} onClick={() => allowMemory(true)}>{t('runtime.keepAccess')}</Button>}</div>}
          {savedAccess && granted && !approvalExpired && <Text c="dimmed" size="sm">{t('runtime.accessActive')}</Text>}
          {approvalExpired && <div><Button variant="light" disabled={disabled || !accessKnown} onClick={() => allowMemory(true)}>{t('runtime.confirmStartup')}</Button><Text c="dimmed" size="sm" mt="sm">{t('runtime.confirmVersion')}</Text></div>}
        </>}
      </Stack></Paper>
      <Accordion variant="separated" radius="lg"><Accordion.Item value="diagnostics"><Accordion.Control>{t('runtime.diagnostics')}</Accordion.Control><Accordion.Panel>
        <dl className="rayloom-runtime-diagnostics"><div><dt>{t('runtime.owner')}</dt><dd>{runtime.pid ?? '—'}</dd></div><div><dt>{t('runtime.agentMemory')}</dt><dd>{runtime.memory ? Math.round(runtime.memory.rss / 1024 / 1024) + (" "+t('runtime.megabytes')) : '—'}</dd></div><div><dt>{t('runtime.privileges')}</dt><dd>{accessKnown ? granted ? t('runtime.admin') : t('runtime.standard') : t('runtime.lookingUp')}</dd></div><div><dt>{t('runtime.buses')}</dt><dd>{runtime.hardware?.i2cBusCount ?? '—'}</dd></div><div><dt>{t('runtime.htmlRuntime')}</dt><dd>{runtime.htmlRenderer ? t('runtime.running') : t('runtime.notUsed')}</dd></div></dl>
        <Text size="sm" c="dimmed">{t('runtime.diagnosticHelp')}</Text>
      </Accordion.Panel></Accordion.Item></Accordion>
      <div><Button variant="subtle" color="gray" disabled={busy} loading={quitting} onClick={() => void quit()}>{t('runtime.quit')}</Button></div>
    </>}
  </Stack>;
}
