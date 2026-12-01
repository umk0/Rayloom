import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranslator,languages,messageKeys,resolveLocale,validateLocales} from '../shared/locale.mjs';

test('locales follow the OS language, including both Chinese scripts',()=>{
 assert.equal(resolveLocale(['xyz','es-MX']),'es');
 assert.equal(resolveLocale(['zh-Hans-TW']),'zh-Hans');
 assert.equal(resolveLocale(['zh-HK']),'zh-Hant');
 assert.equal(resolveLocale(['xyz']),'en');
});

test('each language has all navigation, setup and update messages',()=>{
 validateLocales();
 for(const locale of Object.keys(languages)){
  const translate=createTranslator(locale);
  for(const key of messageKeys)assert.ok(translate(key,{version:'1.0.5'}).trim(),locale+' '+key);
  assert.match(translate('available',{version:'1.0.5'}),/1\.0\.5/);
 }
});
