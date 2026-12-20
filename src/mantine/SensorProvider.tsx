import {useEffect, useRef, useState} from 'react';
import {useTranslations} from './useLocale';
import {Alert, Button, Group, Paper, Stack, Text, Title} from '@mantine/core';
import type {SensorProviderAction, SensorProviderStatus} from '../types';
import {cleanPanelError} from '../../shared/panel-session.mjs';
import {localizeError} from '../../shared/localized-errors.mjs';

type Props = {
  virtual: boolean;
  sensors: number | null;
  unavailable: boolean;
  onActivated: () => void;
};

export function SensorProvider({virtual, sensors, unavailable, onActivated}: Props) {
 const t=useTranslations();
  const [status, setStatus] = useState<SensorProviderStatus | null>(null);
  const [busy, setBusy] = useState<SensorProviderAction | null>(null);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    let current = true;
    active.current = true;
    window.rayloom.sensorProvider('status').then(value => {
      if (current) setStatus(value);
    }).catch(reason => { if (current) setError(cleanPanelError(reason)); });
    return () => { current = false; active.current = false; };
  }, []);

  async function run(action: SensorProviderAction) {
    setBusy(action);
    setError('');
    try {
      const result = await window.rayloom.sensorProvider(action);
      if (active.current && result) {
        setStatus(result);
        if (action !== 'status' && action !== 'download') onActivated();
      }
    } catch (reason) {
      if (active.current) setError(cleanPanelError(reason));
      // Copy may have succeeded even if reconnecting the core failed.
      if (active.current && action !== 'status') {
        try {
          const result = await window.rayloom.sensorProvider('status');
          if (active.current) setStatus(result);
        } catch {}
      }
    } finally { if (active.current) setBusy(null); }
  }

  const installed = status === 'installed';
  const message = installed
    ? virtual ? t('sensor.installedVerified')
      : unavailable ? t('sensor.disconnected')
      : sensors === null ? t('sensor.connecting')
      : sensors === 0 ? t('sensor.none') : t('sensor.connected')
    : status === 'different' ? t('sensor.different')
    : status === 'missing' ? t('sensor.missing')
    : status === 'bundled-missing' ? t('sensor.bundleMissing')
    : error ? t('sensor.failedCheck') : t('sensor.checking');
  return <Paper className="settings-panel" withBorder p="md" mb="md">
    <Stack gap="xs">
      <Title order={3}>{t('sensor.windowsTitle')}</Title>
      <Text size="sm" role="status">{message}</Text>
      {(status === 'missing' || status === 'different') && <>
        <Text size="sm">{virtual ? t('sensor.virtualHelp') : t('sensor.installHelp')}</Text>
        <Group gap="xs">
          <Button disabled={!!busy} loading={busy === 'download-install'} onClick={() => void run('download-install')}>{t('sensor.install')}</Button>
          <Button variant="default" disabled={!!busy} onClick={() => void run('download')}>{t('sensor.download')}</Button>
          <Button variant="default" disabled={!!busy} loading={busy === 'install'} onClick={() => void run('install')}>
            {status === 'different' ? t('sensor.selectReplacement') : t('sensor.selectDownloaded')}
          </Button>
        </Group>
      </>}
      {installed && virtual && <Text size="sm">{t('sensor.virtualSwitch')}</Text>}
      {installed && !virtual && (unavailable || sensors === 0) && <>
        <Text size="sm">{t('sensor.retryHelp')}</Text>
        <Button variant="default" disabled={!!busy} loading={busy === 'activate'} onClick={() => void run('activate')}>{t('sensor.activate')}</Button>
      </>}
      {!status && error && <Button variant="default" disabled={!!busy} onClick={() => void run('status')}>{t('sensor.retry')}</Button>}
      {error && <Alert color="red" role="alert">{localizeError(error,t)}</Alert>}
    </Stack>
  </Paper>;
}
