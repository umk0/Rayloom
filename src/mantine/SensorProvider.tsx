import {useEffect, useRef, useState} from 'react';
import {Alert, Button, Group, Paper, Stack, Text, Title} from '@mantine/core';
import type {SensorProviderAction, SensorProviderStatus} from '../types';
import {cleanPanelError} from '../../shared/panel-session.mjs';

type Props = {
  virtual: boolean;
  sensors: number | null;
  unavailable: boolean;
  onActivated: () => void;
};

export function SensorProvider({virtual, sensors, unavailable, onActivated}: Props) {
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
    ? virtual ? 'Проверенная библиотека установлена.'
      : unavailable ? 'Библиотека установлена, но датчики не подключились.'
      : sensors === null ? 'Проверяем подключение датчиков…'
      : sensors === 0 ? 'Windows не вернула доступных датчиков.' : 'Библиотека подключена.'
    : status === 'different' ? 'Найдена другая версия библиотеки датчиков.'
    : status === 'missing' ? 'Для подсветки по температуре и нагрузке нужна библиотека OpenRGB.'
    : status === 'bundled-missing' ? 'Файлы встроенной библиотеки отсутствуют. Проверьте целостность установки Rayloom.'
    : error ? 'Не удалось проверить библиотеку.' : 'Проверяем библиотеку…';
  return <Paper className="settings-panel" withBorder p="md" mb="md">
    <Stack gap="xs">
      <Title order={3}>Библиотека датчиков Windows</Title>
      <Text size="sm" role="status">{message}</Text>
      {(status === 'missing' || status === 'different') && <>
        <Text size="sm">{virtual ? 'В виртуальной студии можно настроить правила на тестовом датчике.' : 'Обычные эффекты и сцены уже доступны. При подключении датчиков подсветка может ненадолго приостановиться. Для защищённого движка Windows может запросить подтверждение.'}</Text>
        <Group gap="xs">
          <Button disabled={!!busy} loading={busy === 'download-install'} onClick={() => void run('download-install')}>Установить библиотеку</Button>
          <Button variant="default" disabled={!!busy} onClick={() => void run('download')}>Скачать из OpenRGB</Button>
          <Button variant="default" disabled={!!busy} loading={busy === 'install'} onClick={() => void run('install')}>
            {status === 'different' ? 'Выбрать DLL для замены' : 'Выбрать скачанную DLL'}
          </Button>
        </Group>
      </>}
      {installed && virtual && <Text size="sm">Чтобы увидеть реальные датчики, выберите «Настройки → Режим оборудования → Моё оборудование».</Text>}
      {installed && !virtual && (unavailable || sensors === 0) && <>
        <Text size="sm">Повторите подключение. Некоторым датчикам нужен доступ к оборудованию из настроек фонового движка.</Text>
        <Button variant="default" disabled={!!busy} loading={busy === 'activate'} onClick={() => void run('activate')}>Подключить датчики</Button>
      </>}
      {!status && error && <Button variant="default" disabled={!!busy} onClick={() => void run('status')}>Проверить ещё раз</Button>}
      {error && <Alert color="red" role="alert">{error}</Alert>}
    </Stack>
  </Paper>;
}
