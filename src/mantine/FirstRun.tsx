import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Checkbox,Group,Modal,Stack,Text} from '@mantine/core';
import type {LocaleTranslator} from './useLocale';
import {cleanPanelError} from '../../shared/panel-session.mjs';
import {localizeError} from '../../shared/localized-errors.mjs';

export function FirstRun({mode,ready,t,dir}:{mode:string;ready:boolean;t:LocaleTranslator;dir:'ltr'|'rtl'}){
  const [opened,setOpened]=useState(false);
  const [memory,setMemory]=useState(false),[autoStart,setAutoStart]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const applying=useRef(false);

  useEffect(()=>{
    if(window.rayloom.platform!=='win32'||mode!=='hardware'){
      setOpened(false);
      return;
    }
    let active=true;
    void window.rayloom.studio('first-run.status').then(status=>{
      if(active)setOpened(status?.pending===true);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[mode]);

  async function complete(skip=false){
    if(applying.current)return;
    applying.current=true;
    setBusy(true);setError('');
    try{
      await window.rayloom.studio('first-run.complete',{memory:!skip&&memory,autoStart:!skip&&autoStart});
      setOpened(false);
    }catch(error){
      setError(cleanPanelError(error));
    }finally{
      applying.current=false;setBusy(false);
    }
  }

  return <Modal opened={opened} onClose={()=>{}} withCloseButton={false} closeOnClickOutside={false}
    closeOnEscape={false} title={t('firstRun')} centered size="md" classNames={{root:'rayloom'}}>
    <Stack gap="lg" dir={dir}>
      <Checkbox checked={memory} disabled={busy} onChange={event=>setMemory(event.currentTarget.checked)}
        label={t('memory')}
        description={t('memoryHelp')}/>
      <Checkbox checked={autoStart} disabled={busy} onChange={event=>setAutoStart(event.currentTarget.checked)}
        label={t('startup')}
        description={t('startupHelp')}/>
      {busy&&memory&&<Text size="sm" role="status">{t('permission')}</Text>}
      {!ready&&!busy&&(memory||autoStart)&&<Text size="sm" role="status">{t('wait')}</Text>}
      {error&&<Alert color={/отмен|cancel/i.test(error)?'gray':'red'} role="alert">{localizeError(error,t)}</Alert>}
      <Group justify="space-between">
        <Button variant="subtle" color="gray" disabled={busy} onClick={()=>void complete(true)}>{t('skip')}</Button>
        <Button loading={busy} disabled={!ready&&(memory||autoStart)} onClick={()=>void complete()}>{t('continue')}</Button>
      </Group>
    </Stack>
  </Modal>;
}
