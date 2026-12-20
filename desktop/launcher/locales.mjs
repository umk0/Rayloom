// SPDX-License-Identifier: GPL-2.0-or-later
import {createLocaleCatalog,messageKeys} from '../../shared/locale.mjs';

const defaults=createLocaleCatalog();
export const launcherLocales=Object.keys(defaults.languages);
export const launcherLocale=(preferences,catalog=defaults)=>catalog.resolve(preferences);
export function launcherLabels(locale,catalog=defaults){
 const text=catalog.translator(locale);
 return Object.fromEntries(messageKeys.filter(key=>key.startsWith('launcher.')).map(key=>[key.slice(9),text(key)]));
}