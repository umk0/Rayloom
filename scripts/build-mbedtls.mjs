// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const { windowsMbedTls: source } = JSON.parse(fs.readFileSync(path.join(root, 'docs/sources.lock.json'), 'utf8'));
const release = `mbedtls-${source.version}`;
const archive = path.join(root, 'downloads', release + '.tar.bz2');
const destination = path.join(root, 'tooling', 'mbedtls');
const libraries = ['mbedcrypto.lib', 'mbedx509.lib', 'mbedtls.lib'];
const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function inventory(root, directory = root) {
  return fs.readdirSync(directory, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? inventory(root, file) : [[path.relative(root, file), hashFile(file)]];
  });
}

assert.equal(process.env.VSCMD_ARG_TGT_ARCH, 'x64', 'Run the native x64 build environment first.');
assert.ok(fs.existsSync(archive), `Run node scripts/bootstrap.mjs to download ${release}.`);
assert.equal(hashFile(archive), source.sha256, `Invalid source checksum for ${release}.`);
const versionTools = path.join(process.env.VSINSTALLDIR, 'Common7', 'IDE', 'CommonExtensions', 'Microsoft', 'CMake');
const cmake = path.join(versionTools, 'CMake', 'bin', 'cmake.exe');
const ninja = path.join(versionTools, 'Ninja', 'ninja.exe');
assert.ok([cmake, ninja].every(file => fs.existsSync(file)), 'Install the C++ CMake tools component of Visual Studio 2022 Build Tools.');
console.log(`${release}: checking archive and native tool versions.`);
const versionOptions = {encoding: 'utf8', timeout: 30000};
const inputs = {
  archive: source.sha256,
  script: hashFile(import.meta.filename),
  msvc: process.env.VCToolsVersion,
  windowsSdk: process.env.WindowsSDKVersion,
  cmake: execFileSync(cmake, ['--version'], versionOptions).split(/\r?\n/)[0],
  ninja: execFileSync(ninja, ['--version'], versionOptions).trim(),
};
const manifest = path.join(destination, 'build.json');
if (fs.existsSync(manifest)) {
  const previous = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  if (JSON.stringify(previous.inputs) === JSON.stringify(inputs)) {
    assert.deepEqual(inventory(destination).filter(([name]) => name !== 'build.json'), previous.files,
      `The cached build of ${release} differs from its manifest. Move it out of tooling and rebuild.`);
    console.log(`${release}: verified cached build.`);
    process.exit(0);
  }
}

fs.mkdirSync(path.dirname(destination), {recursive: true});
const work = fs.mkdtempSync(path.join(path.dirname(destination), '.mbedtls-source-'));
const stage = fs.mkdtempSync(path.join(path.dirname(destination), '.mbedtls-'));
try {
  console.log(`${release}: extracting the verified source archive.`);
  const sevenZip = path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
  const extractOptions = {stdio: ['ignore', 'inherit', 'inherit'], timeout: 120000, windowsHide: true};
  for (const input of [archive, path.join(work, `${release}.tar`)]) {
    execFileSync(sevenZip, ['x', '-y', '-bso0', '-bsp0', `-o${work}`, input], extractOptions);
  }
  const tree = path.join(work, release);
  // Keep the temporary checkout path out of __FILE__ and compiler metadata.
  const compilerFlags = `/Brepro /d1trimfile:"${work}"`;
  console.log(`${release}: configuring the static libraries with CMake.`);
  const buildOptions = {stdio: ['ignore', 'inherit', 'inherit'], timeout: 300000};
  execFileSync(cmake, ['-S', tree, '-B', tree, '-G', 'Ninja', `-DCMAKE_MAKE_PROGRAM=${ninja}`,
    '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_TRY_COMPILE_CONFIGURATION=Release', `-DCMAKE_C_FLAGS=${compilerFlags}`,
    '-DENABLE_PROGRAMS=OFF', '-DENABLE_TESTING=OFF', '-DUSE_STATIC_MBEDTLS_LIBRARY=ON',
    '-DUSE_SHARED_MBEDTLS_LIBRARY=OFF'], buildOptions);
  console.log(`${release}: compiling the static libraries.`);
  execFileSync(cmake, ['--build', tree, '--target', 'mbedtls', '--parallel', '4'], buildOptions);
  fs.cpSync(path.join(tree, 'include'), path.join(stage, 'include'), {recursive: true});
  fs.mkdirSync(path.join(stage, 'lib'));
  for (const lib of libraries) fs.copyFileSync(path.join(tree, 'library', lib), path.join(stage, 'lib', lib));
  fs.writeFileSync(path.join(stage, 'build.json'), JSON.stringify({inputs, files: inventory(stage)}, null, 2) + '\n');
  const previous = stage + '.previous';
  if (fs.existsSync(destination)) fs.renameSync(destination, previous);
  try { fs.renameSync(stage, destination); }
  catch (error) {
    if (fs.existsSync(previous)) fs.renameSync(previous, destination);
    throw error;
  }
  fs.rmSync(previous, {recursive: true, force: true});
  console.log(`${release}: built and verified from the official source archive.`);
} finally {
  fs.rmSync(work, {recursive: true, force: true});
  fs.rmSync(stage, {recursive: true, force: true});
}
