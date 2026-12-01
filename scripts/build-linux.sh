#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD
jobs=${RAYLOOM_JOBS:-2}
phase=${1:-all}
case "$phase" in
  all|prepare|core|plugins) ;;
  *) echo 'Usage: build-linux.sh [all|prepare|core|plugins]' >&2; exit 2 ;;
esac
work="$root/tooling/linux-build"
mkdir -p "$work"
read -r tls_version tls_url tls_sha < <(node -p "(({version,url,sha256})=>[version,url,sha256].join(' '))(require('./docs/sources.lock.json').windowsMbedTls)")
tls_source="$work/mbedtls-$tls_version"

if [[ "$phase" == all || "$phase" == prepare ]]; then
  node node_modules/electron/install.js
  test -x node_modules/electron/dist/electron
  archive="$work/mbedtls-$tls_version.tar.bz2"
  if [ ! -f "$archive" ]; then
    curl --fail --location --connect-timeout 20 --max-time 240 --retry 3 "$tls_url" --output "$archive.partial"
    mv "$archive.partial" "$archive"
  fi
  printf '%s  %s\n' "$tls_sha" "$archive" | sha256sum --check
  tar -xf "$archive" -C "$work"
  cmake -S "$tls_source" -B "$work/tls" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DENABLE_PROGRAMS=OFF -DENABLE_TESTING=OFF -DUSE_STATIC_MBEDTLS_LIBRARY=ON -DUSE_SHARED_MBEDTLS_LIBRARY=OFF
  cmake --build "$work/tls" --target mbedtls --parallel "$jobs"
fi

if [[ "$phase" == all || "$phase" == core ]]; then
  if [ ! -r core/qt/resources.qrc ]; then
    echo 'Missing tracked Qt resource: core/qt/resources.qrc' >&2
    exit 1
  fi
  test -f "$work/tls/library/libmbedtls.a"
  mkdir -p "$work/core" "$root/core/release"
  (
    cd "$work/core"
    qmake6 "$root/core/OpenRGB.pro" 'CONFIG+=release' "DESTDIR=$root/core/release" \
      "INCLUDEPATH+=$tls_source/include" "QMAKE_LIBDIR+=$work/tls/library"
    make -j "$jobs"
  )
  test -x core/release/rayloom-core
fi

if [[ "$phase" == all || "$phase" == plugins ]]; then
  node scripts/generate-effect-bindings.mjs
  for plugin in effects scheduler http-hook hardware-sync e131 visual-map skin; do
    mkdir -p "$work/$plugin" "$root/plugins/$plugin/release"
    project=("$root"/plugins/"$plugin"/*.pro)
    test "${#project[@]}" -eq 1
    (
      cd "$work/$plugin"
      qmake6 "${project[0]}" 'CONFIG+=release' "DESTDIR=$root/plugins/$plugin/release"
      make prebuild_json_target
      make -j "$jobs"
    )
  done
fi

if [[ "$phase" == all ]]; then
  npm run build
fi
