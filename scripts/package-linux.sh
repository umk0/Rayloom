#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  x64) test "$(uname -m)" = x86_64 ;;
  arm64) test "$(uname -m)" = aarch64 ;;
  *) echo 'Usage: package-linux.sh x64|arm64' >&2; exit 2 ;;
esac
test -x core/release/rayloom-core
version=$(node -p "require('./package.json').version")
archive="Rayloom-$version-Linux-$1-preview.tar.gz"
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
bundle="$temp/Rayloom"
mkdir -p "$bundle/core/release" "$bundle/plugins"
cp -R desktop shared dist licenses sdk data package.json LICENSE "$bundle/"
cp -R public "$bundle/public"
cp core/release/rayloom-core "$bundle/core/release/"
cp -R node_modules/electron/dist "$bundle/electron"
printf '{"schemaVersion":1,"kind":"linux-preview"}\n' > "$bundle/portable-release.json"
for plugin in effects scheduler http-hook hardware-sync e131 visual-map skin; do
  mkdir -p "$bundle/plugins/$plugin/release"
  cp plugins/"$plugin"/release/*.so "$bundle/plugins/$plugin/release/"
  cp "plugins/$plugin/LICENSE" "$bundle/plugins/$plugin/"
done
cat > "$bundle/rayloom" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
command -v node >/dev/null || { echo 'Rayloom requires Node.js 24 on PATH.' >&2; exit 1; }
exec "$root/electron/electron" "$root" "$@"
SH
chmod +x "$bundle/rayloom"
mkdir -p artifacts/distribution
tar -czf "artifacts/distribution/$archive" -C "$temp" Rayloom
(cd artifacts/distribution && sha256sum "$archive" > "$archive.sha256")
