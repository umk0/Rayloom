// SPDX-License-Identifier: GPL-2.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { launcherLabels, launcherLocale, launcherLocales } from '../desktop/launcher/locales.mjs';

test('Windows preferred languages choose a supported regional language and script', () => {
  assert.equal(launcherLocale(['xx-YY', 'ru-RU']), 'ru');
  assert.equal(launcherLocale(['ar-SA', 'en-US']), 'en');
  assert.equal(launcherLocale(['pt-BR', 'ru-RU']), 'ru');
  assert.equal(launcherLocale(['invalid locale', 'sv-SE']), 'en');
});

test('every launcher locale includes all operation, recovery and control messages', () => {
  for (const locale of launcherLocales) {
    const labels = launcherLabels(locale);
    assert.deepEqual(Object.keys(labels), Object.keys(launcherLabels('en')), locale);
    for (const [key, label] of Object.entries(labels)) {
      assert.ok(label?.trim(), locale + ':' + key);
    }
  }
});
