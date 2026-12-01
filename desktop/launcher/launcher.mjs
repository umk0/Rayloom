// SPDX-License-Identifier: GPL-2.0-or-later
import { launcherLabels, launcherLocale } from './locales.mjs';

const byId = id => document.getElementById(id);
const phase = byId('phase');
const amount = byId('amount');
const progress = byId('progress');
const retry = byId('retry');
const close = byId('close');
let appeared = false;

function render(state) {
  const locale = launcherLocale(state.languages ?? navigator.languages);
  const text = launcherLabels(locale);
  const failed = state.phase === 'error';
  const fraction = Number.isFinite(state.progress) ? Math.max(0, Math.min(1, state.progress)) : null;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('error', failed);
  if (phase.textContent !== text[state.phase]) phase.textContent = text[state.phase];
  amount.textContent = fraction === null ? (state.version ? 'v' + state.version : '') :
    new Intl.NumberFormat(locale, { style: 'percent' }).format(fraction);
  progress.hidden = failed;
  progress.setAttribute('aria-label', text[state.phase]);
  if (fraction === null) progress.removeAttribute('value');
  else progress.value = fraction * 100;
  byId('problem').hidden = !failed;
  byId('detail').textContent = state.reason === 'busy' ? text.busy : state.reason === 'damaged'
    ? (locale === 'ru' ? 'Проверка файлов Rayloom не прошла. Профиль сохранён.' : 'The Rayloom file check failed. Your profile was kept.')
    : (state.detail ?? '');
  retry.hidden = !state.retry;
  retry.textContent = text.retry;
  close.textContent = text.close;
  if (failed && !appeared) (state.retry ? retry : close).focus();
  appeared = failed;
}

render({ phase: 'preparing' });
window.launcher.onState(render);
retry.addEventListener('click', () => window.launcher.action('retry'));
close.addEventListener('click', () => window.launcher.action('close'));
