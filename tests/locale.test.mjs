import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import appLocales from '../desktop/app-locales.cjs';
import {createLocaleCatalog,createTranslator,languages,messageKeys,resolveLocale,validateLocales} from '../shared/locale.mjs';
import {localizeError} from '../shared/localized-errors.mjs';
import {localizedCanvasTemplates} from '../shared/canvas-templates.mjs';
import {canvasControls} from '../desktop/canvas-source.mjs';

test('English and Russian follow supported OS language preferences',()=>{
 assert.deepEqual(Object.keys(languages),['en','ru']);
 assert.equal(resolveLocale(['xyz','es-MX','ru-RU']),'ru');
 assert.equal(resolveLocale(['en-GB']),'en');
 assert.equal(resolveLocale(['xyz']),'en');
});

test('a new catalog appears by its filename code and falls back per message',()=>{
 const catalog=createLocaleCatalog({
  'fr-CA':{name:'Français canadien',direction:'ltr',messages:{light:'Mon éclairage',available:'Version sans paramètre'}},
  ar:{name:'العربية',direction:'rtl',messages:{settings:'الإعدادات','counts.devices.two':'جهازان ({count})'}},
 });
 assert.equal(catalog.languages['fr-CA'],'Français canadien');
 assert.equal(catalog.resolve(['fr_CA']),'fr-CA');
 assert.equal(catalog.translator('fr-CA')('light'),'Mon éclairage');
 assert.equal(catalog.translator('fr-CA')('devices'),'Devices');
 assert.equal(catalog.translator('fr-CA')('available',{version:'1.0.6'}),'Rayloom 1.0.6 is available');
 assert.equal(catalog.direction('ar'),'rtl');
 assert.equal(catalog.translator('ar')('counts.devices',{count:2}),'جهازان (2)');
});

test('a language JSON placed on disk is picked up by the desktop reader',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'rayloom-locales-'));
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const tree=createLocaleCatalog(appLocales.readCatalogs(directory));
 assert.deepEqual(Object.keys(tree.languages),['en','ru']);
 await fs.writeFile(path.join(directory,'de.json'),JSON.stringify({name:'Deutsch',messages:{light:'Mein Licht'}}));
 const loaded=createLocaleCatalog(appLocales.readCatalogs(directory));
 assert.equal(loaded.languages.de,'Deutsch');
 assert.equal(loaded.translator(loaded.resolve(['de-DE']))('light'),'Mein Licht');
 assert.equal(loaded.translator('de')('devices'),'Devices');
 appLocales.saveLanguage(directory,'de','de');
 assert.equal(appLocales.readLanguage(directory),'de');
 assert.equal(loaded.translator('ru')('counts.devices',{count:22}),'22 устройства');
});

test('each language has all navigation, setup and update messages',()=>{
 validateLocales();
 for(const locale of Object.keys(languages)){
  const translate=createTranslator(locale);
  for(const key of messageKeys)assert.ok(translate(key,{version:'1.0.5'}).trim(),locale+' '+key);
  assert.match(translate('available',{version:'1.0.5'}),/1\.0\.5/);
 }
});

test('known launcher and sensor errors follow the locale after IPC transport',()=>{
 const en=createTranslator('en'),ru=createTranslator('ru');
 const sensor="Error invoking remote method 'rayloom:plugin': Error: LibreHardwareMonitor provider is unavailable";
 assert.match(localizeError(sensor,en),/^Could not connect sensors/);
 assert.match(localizeError(sensor,ru),/^Подключить датчики/);
 assert.match(localizeError('Release package manifest mismatch',ru),/манифестом пакета/);
 assert.equal(localizeError('Driver returned status 0x4E',ru),'Driver returned status 0x4E');
});

test('built-in Canvas examples translate user-facing labels without changing their parameter IDs',()=>{
 const custom=createLocaleCatalog({fr:{name:'Français',messages:{'parameter.speed':'Vitesse & mode "rapide"'}}}).translator('fr');
 const [example]=localizedCanvasTemplates(custom);
 assert.match(example.source,/Vitesse &amp; mode &quot;rapide&quot;/);
 assert.deepEqual(canvasControls(example.source).map(({key,label})=>[key,label]),[['speed','Vitesse & mode "rapide"'],['color','Colour']]);
});
