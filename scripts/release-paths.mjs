// SPDX-License-Identifier: GPL-2.0-or-later
import path from 'node:path';
import {resolveReleasePaths} from '../shared/release-paths.mjs';

const paths = resolveReleasePaths(path.resolve(import.meta.dirname, '..'));
// Windows PowerShell reads native stdout using the active console code page.
console.log(JSON.stringify(paths).replace(/[^\x00-\x7f]/g, char =>
  '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')));
